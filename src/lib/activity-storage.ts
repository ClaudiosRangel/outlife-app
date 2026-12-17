import localforage from "localforage";
import type { TrackPoint, TrackerStatus } from "@/hooks/use-activity-tracker";
import {
  finishActivity,
  setActivityMotorized,
  startActivity,
  uploadActivityImage,
  uploadActivityMapSnapshot,
  type ActivityType,
} from "@/lib/api";
import { rekeyTrackPhotos, retryPendingRemotePhotos, uploadTrackPhotos } from "@/lib/activity-photos";
import { supabase } from "@/integrations/supabase/client";

const activeStore = localforage.createInstance({
  name: "outlife",
  storeName: "active_activity",
  description: "Atividade GPS em andamento",
});

const queueStore = localforage.createInstance({
  name: "outlife",
  storeName: "sync_queue",
  description: "Atividades aguardando sincronização",
});

const ACTIVE_KEY = "current";

/** Tempo máximo (ms) permitido para cada tentativa de sincronização de um item da fila (Requirement 5.2). */
const SYNC_TIMEOUT_MS = 15_000;

/**
 * Corre `p` contra um temporizador de `ms` milissegundos: resolve/rejeita
 * com o desfecho de `p` se ela concluir primeiro, ou rejeita com um erro de
 * timeout se o prazo for excedido primeiro — tratado como falha comum pelo
 * chamador (mantém o item na fila, incrementa `attempts`), sem tratamento
 * especial (Requirement 5.3).
 */
async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timeout após ${ms}ms`)), ms)),
  ]);
}

export type ActivePersisted = {
  points: TrackPoint[];
  distance: number;
  duration: number;
  /**
   * Ganho de elevação acumulado (metros, só subidas). Opcional na validação
   * para retrocompatibilidade: registros antigos sem o campo são tratados
   * como `0` e permanecem válidos (Requirement 1.4).
   */
  elevationGain: number;
  status: TrackerStatus;
  updatedAt: number;
  /** ID do registro no Supabase (user_activities), para retomar/finalizar após navegação */
  activityId?: string | null;
  /** Tipo de atividade selecionado */
  activityType?: string | null;
  /**
   * Epoch (ms) do início da atividade, para o Tempo Total (Elapsed_Time),
   * imune à suspensão do timer. Opcional para retrocompatibilidade: registros
   * antigos sem o campo derivam o total do span dos pontos.
   */
  startedAt?: number | null;
  /** Pausa feita pelo usuário (ao reabrir o app continua pausada). */
  manualPaused?: boolean;
};

/**
 * Sinaliza que os dados persistidos de uma atividade ativa existem mas
 * estão corrompidos (schema inválido) ou não puderam ser lidos — estado
 * "não recuperável" (Requirement 3.4). Nunca contém distância, duração ou
 * trajeto derivados dos dados corrompidos.
 */
export type CorruptedActive = { corrupted: true };

const TRACKER_STATUSES: readonly TrackerStatus[] = ["idle", "tracking", "paused", "saving"];

function isValidTrackPoint(value: unknown): value is TrackPoint {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as TrackPoint).lat === "number" &&
    Number.isFinite((value as TrackPoint).lat) &&
    typeof (value as TrackPoint).lng === "number" &&
    Number.isFinite((value as TrackPoint).lng) &&
    typeof (value as TrackPoint).ts === "number" &&
    Number.isFinite((value as TrackPoint).ts)
  );
}

/**
 * Valida o formato de um `ActivePersisted` lido do armazenamento local.
 * Retorna `true` somente quando `points`/`distance`/`duration`/`status`
 * têm exatamente o formato esperado — nunca aceita dados parciais.
 */
function isValidActivePersisted(value: unknown): value is ActivePersisted {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<ActivePersisted>;
  // `elevationGain` é opcional para retrocompatibilidade: registros antigos
  // gravados antes desta mudança não têm o campo e NÃO devem ser invalidados
  // (ausência é tratada como `0`). Quando presente, deve ser número finito
  // >= 0 (Requirement 1.4).
  const elevationGainOk =
    v.elevationGain === undefined ||
    (typeof v.elevationGain === "number" && Number.isFinite(v.elevationGain) && v.elevationGain >= 0);
  return (
    Array.isArray(v.points) &&
    v.points.every(isValidTrackPoint) &&
    typeof v.distance === "number" &&
    Number.isFinite(v.distance) &&
    typeof v.duration === "number" &&
    Number.isFinite(v.duration) &&
    elevationGainOk &&
    typeof v.status === "string" &&
    (TRACKER_STATUSES as readonly string[]).includes(v.status)
  );
}

export async function loadActive(): Promise<ActivePersisted | CorruptedActive | null> {
  try {
    const raw = await activeStore.getItem<unknown>(ACTIVE_KEY);
    if (raw == null) return null;
    if (!isValidActivePersisted(raw)) return { corrupted: true };
    // Normaliza a ausência de `elevationGain` (registros antigos) para `0`,
    // garantindo que o consumidor sempre receba um número (Requirement 1.4).
    return { ...raw, elevationGain: raw.elevationGain ?? 0 };
  } catch {
    // Dados existentes que não puderam ser lidos também são
    // "não recuperáveis" (Requirement 3.4) — distinto de "sem atividade
    // ativa" (null), que só ocorre quando não há registro nenhum.
    return { corrupted: true };
  }
}

export async function saveActive(p: ActivePersisted): Promise<void> {
  try {
    await activeStore.setItem(ACTIVE_KEY, p);
  } catch {
    /* noop */
  }
}

export async function clearActive(): Promise<void> {
  try {
    await activeStore.removeItem(ACTIVE_KEY);
  } catch {
    /* noop */
  }
}

export type QueuedActivity = {
  localId: string;
  remoteId?: string | null;
  destinationId?: string | null;
  startTime: string;
  endTime: string;
  distance_meters: number;
  duration_seconds: number;
  /** Tempo total (início→fim, com paradas), preservado no fluxo offline. */
  elapsed_seconds?: number | null;
  route_geojson: GeoJSON.LineString;
  /** Tipo da atividade, preservado para o fluxo offline (Requirement 2.1). */
  activity_type?: ActivityType | null;
  /** Ganho de elevação acumulado (metros), preservado no fluxo offline (Requirement 1.4). */
  elevation_gain?: number | null;
  /**
   * Snapshot do mapa (WebP) pendente de upload. `localforage` (IndexedDB)
   * serializa `Blob` nativamente, então o snapshot fica guardado na fila e é
   * enviado apenas na sincronização (Requirement 2.2).
   */
  map_snapshot_blob?: Blob | null;
  /** Atividade com motor: fora de ranking/liga/segmentos (aplicado ao sincronizar). */
  is_motorized?: boolean;
  motorized_source?: "user" | "auto" | null;
  /** Dono da atividade: só é enviada com essa conta logada. */
  userId?: string | null;
  /** Texto e foto escolhidos ao finalizar (vão junto quando sincronizar). */
  description?: string | null;
  image_blob?: Blob | null;
  attempts: number;
  lastError?: string;
};

/**
 * Enfileira uma User_Activity finalizada localmente para sincronização
 * posterior. Tenta a operação de escrita em `queueStore` até 3 vezes
 * (Requirement 5.9); só lança após a 3ª falha, para a UI chamadora exibir
 * uma mensagem indicando que os dados da atividade podem não ter sido
 * salvos.
 */
export async function enqueueActivity(a: Omit<QueuedActivity, "attempts">): Promise<void> {
  const MAX_ENQUEUE_ATTEMPTS = 3;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_ENQUEUE_ATTEMPTS; attempt++) {
    try {
      await queueStore.setItem(a.localId, { ...a, attempts: 0 });
      return;
    } catch (e) {
      lastError = e;
    }
  }
  // Banco local (IndexedDB) falhou: guarda uma cópia de emergência no
  // localStorage (sem a imagem do mapa). A sincronização recupera depois.
  try {
    const { map_snapshot_blob: _blob, image_blob: _img, ...rest } = a;
    localStorage.setItem(BACKUP_PREFIX + a.localId, JSON.stringify({ ...rest, attempts: 0 }));
    return;
  } catch {
    throw lastError ?? new Error("Não foi possível guardar a atividade no aparelho.");
  }
}

const BACKUP_PREFIX = "outvitar:activity-backup:";

/** Move as cópias de emergência (localStorage) para a fila normal. */
async function recoverBackups(): Promise<void> {
  if (typeof localStorage === "undefined") return;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(BACKUP_PREFIX)) keys.push(k);
  }
  for (const k of keys) {
    try {
      const item = JSON.parse(localStorage.getItem(k) ?? "null") as QueuedActivity | null;
      if (item?.localId) await queueStore.setItem(item.localId, item);
      localStorage.removeItem(k);
    } catch {
      /* continua no localStorage; tenta na próxima vez */
    }
  }
}

/** Quantas atividades estão guardadas no aparelho aguardando envio. */
export async function countQueued(): Promise<number> {
  let n = 0;
  try {
    n = await queueStore.length();
  } catch {
    /* ignora */
  }
  if (typeof localStorage !== "undefined") {
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith(BACKUP_PREFIX)) n++;
    }
  }
  return n;
}

export async function removeFromQueue(localId: string): Promise<void> {
  await queueStore.removeItem(localId);
}

export async function listQueued(): Promise<QueuedActivity[]> {
  const out: QueuedActivity[] = [];
  await queueStore.iterate<QueuedActivity, void>((value) => {
    out.push(value);
  });
  return out;
}

/**
 * Tenta sincronizar todas as atividades na fila com o Supabase.
 * Retorna número de itens sincronizados com sucesso.
 */
let flushing: Promise<{ synced: number; failed: number }> | null = null;

/** Sincroniza a fila; chamadas simultâneas reaproveitam a mesma execução. */
export function flushQueue(): Promise<{ synced: number; failed: number }> {
  if (flushing) return flushing;
  flushing = doFlushQueue().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function doFlushQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { synced: 0, failed: 0 };
  }
  await recoverBackups().catch(() => {});
  await retryPendingRemotePhotos().catch(() => {});
  // Só envia as atividades da conta logada (num celular compartilhado, a de
  // outra pessoa fica guardada até ela entrar de novo).
  const { data: sessionData } = await supabase.auth.getSession();
  const currentUserId = sessionData.session?.user.id ?? null;
  if (!currentUserId) return { synced: 0, failed: 0 };
  const items = (await listQueued()).filter((it) => !it.userId || it.userId === currentUserId);
  let synced = 0;
  let failed = 0;
  for (const item of items) {
    let createdRemoteId: string | null = null;
    try {
      let remoteId = item.remoteId;
      if (!remoteId) {
        // Req 2.3: preserva o Activity_Type ao criar a atividade no sync.
        const created = await withTimeout(
          startActivity(item.destinationId ?? null, item.activity_type ?? null),
          SYNC_TIMEOUT_MS,
        );
        remoteId = created.id;
        createdRemoteId = created.id;
      }

      // Req 2.4/2.5: upload do snapshot pendente, isolado em try interno —
      // uma falha (exceção ou timeout) deixa o snapshot ausente mas NÃO
      // bloqueia a sincronização da atividade.
      let map_snapshot_url: string | undefined;
      if (item.map_snapshot_blob) {
        try {
          map_snapshot_url = await withTimeout(
            uploadActivityMapSnapshot(item.map_snapshot_blob),
            SYNC_TIMEOUT_MS,
          );
        } catch {
          // snapshot fica ausente; a sincronização da atividade prossegue.
        }
      }

      // Foto escolhida ao finalizar (best-effort, como o mapa).
      let image_url: string | undefined;
      if (item.image_blob) {
        try {
          const type = item.image_blob.type || "image/jpeg";
          const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
          image_url = await withTimeout(
            uploadActivityImage(new File([item.image_blob], `atividade.${ext}`, { type })),
            SYNC_TIMEOUT_MS,
          );
        } catch {
          // a atividade é enviada mesmo sem a foto
        }
      }

      const finished = await withTimeout(
        finishActivity(remoteId!, {
          description: item.description ?? null,
          image_url,
          distance_meters: item.distance_meters,
          duration_seconds: item.duration_seconds,
          elapsed_seconds: item.elapsed_seconds ?? null,
          route_geojson: item.route_geojson,
          activity_type: item.activity_type ?? null, // Req 2.3
          elevation_gain: item.elevation_gain ?? null, // Req 1.4
          map_snapshot_url, // Req 2.4 (undefined quando ausente/falhou)
        }),
        SYNC_TIMEOUT_MS,
      );
      await removeFromQueue(item.localId);
      synced += 1;
      // O servidor pode ter gravado num registro novo (o antigo tinha sumido).
      const finalId = finished?.id ?? remoteId!;
      if (item.is_motorized) {
        await setActivityMotorized(finalId, true, item.motorized_source ?? "user").catch(() => false);
      }
      // Fotos do percurso guardadas com o id da fila: sobem agora. Se falhar,
      // passam a seguir o id do servidor e sobem na próxima sincronização.
      try {
        await uploadTrackPhotos(finalId, item.localId);
      } catch {
        await rekeyTrackPhotos(item.localId, `remote:${finalId}`).catch(() => {});
      }
    } catch (e) {
      failed += 1;
      await queueStore.setItem(item.localId, {
        ...item,
        // Guarda o registro já criado no servidor para não criar outro na
        // próxima tentativa.
        remoteId: createdRemoteId ?? item.remoteId,
        attempts: item.attempts + 1,
        lastError: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return { synced, failed };
}
