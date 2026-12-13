// Fotos tiradas DURANTE a gravação, guardadas no aparelho com o ponto do
// trajeto (funciona sem internet). Ao finalizar, sobem para o servidor e ficam
// em user_activities.photos; aparecem no mapa e no vídeo do percurso.
import localforage from "localforage";
import { supabase } from "@/integrations/supabase/client";
import { appendToActivityGallery, uploadActivityImage } from "@/lib/api";
import { haversineMeters } from "@/lib/haversine";

export type TrackPhoto = { url: string; lat: number; lng: number; ts: number };

type StoredPhoto = { id: string; key: string; blob: Blob; type: string; lat: number; lng: number; ts: number };

/** Chave das fotos da atividade em andamento (antes de ter id no servidor). */
export const CURRENT_KEY = "current";
export const MAX_TRACK_PHOTOS = 30;

const store = localforage.createInstance({
  name: "outlife",
  storeName: "activity_photos",
  description: "Fotos tiradas durante a gravação",
});

async function all(): Promise<StoredPhoto[]> {
  const out: StoredPhoto[] = [];
  await store.iterate<StoredPhoto, void>((v) => {
    out.push(v);
  });
  return out.sort((a, b) => a.ts - b.ts);
}

export async function addTrackPhoto(file: Blob, pos: { lat: number; lng: number }, key = CURRENT_KEY): Promise<number> {
  const mine = (await all()).filter((p) => p.key === key);
  if (mine.length >= MAX_TRACK_PHOTOS) throw new Error(`Máximo de ${MAX_TRACK_PHOTOS} fotos por atividade.`);
  const id = crypto.randomUUID();
  await store.setItem(id, { id, key, blob: file, type: file.type || "image/jpeg", lat: pos.lat, lng: pos.lng, ts: Date.now() });
  return mine.length + 1;
}

export async function countTrackPhotos(key = CURRENT_KEY): Promise<number> {
  return (await all()).filter((p) => p.key === key).length;
}

/** Atividade finalizada offline: as fotos passam a seguir o id da fila. */
export async function rekeyTrackPhotos(from: string, to: string): Promise<void> {
  for (const p of (await all()).filter((x) => x.key === from)) {
    await store.setItem(p.id, { ...p, key: to });
  }
}

export async function discardTrackPhotos(key = CURRENT_KEY): Promise<void> {
  for (const p of (await all()).filter((x) => x.key === key)) await store.removeItem(p.id);
}

/**
 * Sobe as fotos guardadas e grava em user_activities.photos (soma às já
 * existentes). Apaga do aparelho só o que subiu. Retorna as fotos gravadas.
 */
const uploading = new Map<string, Promise<TrackPhoto[]>>();

export function uploadTrackPhotos(activityId: string, key = CURRENT_KEY): Promise<TrackPhoto[]> {
  // Evita subir a mesma foto duas vezes quando a sincronização roda junto.
  const running = uploading.get(key);
  if (running) return running;
  const p = doUpload(activityId, key).finally(() => uploading.delete(key));
  uploading.set(key, p);
  return p;
}

async function doUpload(activityId: string, key: string): Promise<TrackPhoto[]> {
  const local = (await all()).filter((p) => p.key === key);
  if (local.length === 0) return [];
  const uploaded: TrackPhoto[] = [];
  const done: string[] = [];
  let failure: unknown = null;
  for (const p of local) {
    try {
    const ext = p.type.includes("png") ? "png" : p.type.includes("webp") ? "webp" : "jpg";
    const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    const file = new File([p.blob], `foto-${p.ts}.${ext}`, { type: mime });
    const url = await uploadActivityImage(file);
    uploaded.push({ url, lat: p.lat, lng: p.lng, ts: p.ts });
    done.push(p.id);
    } catch (e) {
      failure = e;
      break;
    }
  }
  if (uploaded.length === 0) throw failure ?? new Error("Falha ao enviar fotos");
  const { data: row } = await supabase
    .from("user_activities" as never)
    .select("photos")
    .eq("id", activityId)
    .maybeSingle();
  const existing = ((row as { photos?: TrackPhoto[] | null } | null)?.photos ?? []) as TrackPhoto[];
  const merged = [...existing, ...uploaded].slice(0, MAX_TRACK_PHOTOS);
  const { error } = await supabase
    .from("user_activities" as never)
    .update({ photos: merged } as never)
    .eq("id", activityId);
  if (error) throw error;
  for (const id of done) await store.removeItem(id);
  // Também entram na galeria da atividade (post da comunidade + capa).
  await appendToActivityGallery(
    activityId,
    uploaded.map((u) => u.url),
  ).catch(() => {});
  if (failure) throw failure;
  return merged;
}

/** Quantas fotos do percurso ainda estão no aparelho esperando envio. */
export async function countPendingTrackPhotos(): Promise<number> {
  return (await all()).filter((p) => p.key !== CURRENT_KEY).length;
}

/** Reenvia fotos de atividades já sincronizadas cujo upload falhou antes. */
export async function retryPendingRemotePhotos(): Promise<void> {
  const keys = new Set((await all()).map((p) => p.key).filter((k) => k.startsWith("remote:")));
  for (const key of keys) {
    await uploadTrackPhotos(key.slice("remote:".length), key).catch(() => {});
  }
}

/**
 * Posição de cada foto ao longo do trajeto (0..1, pelo índice do ponto mais
 * próximo), para o vídeo mostrar a foto quando o percurso passa por ali.
 * Função pura.
 */
export function photoProgressOnPath(
  path: { lat: number; lng: number }[],
  photos: { lat: number; lng: number }[],
): number[] {
  if (path.length < 2) return photos.map(() => 0);
  return photos.map((ph) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < path.length; i++) {
      const d = haversineMeters(path[i], ph);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best / (path.length - 1);
  });
}
