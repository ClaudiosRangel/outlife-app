import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { LocationTracking } from "@outlife/capacitor-location-tracking";
import { haversineMeters } from "@/lib/haversine";
import { shouldCheckpoint } from "@/lib/location-checkpoint";
import { getProfile, MISSING_ACCURACY_POLICY } from "@/lib/tracking-config";
import { validatePoint, type RawSample } from "@/lib/point-validation";
import {
  computeSmoothedSpeed,
  pushWindow,
  type SpeedWindowPoint,
} from "@/lib/instant-speed";
import {
  deriveGpsSignal,
  pushAccuracy,
  type GpsSignalState,
} from "@/lib/gps-signal";
import type { ActivityType } from "@/lib/activity-metrics";
import {
  createElevationGainState,
  pushElevationSample,
  type ElevationGainState,
} from "@/lib/elevation-gain";
import { elapsedTotalSeconds } from "@/lib/activity-duration";
import {
  creditedInWindow,
  isStationary,
  movingCredit,
  NO_SIGNAL_PAUSE_MS,
  reportsStandingStill,
  stopRadiusFor,
  TIMING_MAX_ACCURACY_M,
  trimWindow,
  type WindowSample,
} from "@/lib/auto-pause";
import { isAutoPauseEnabled } from "@/lib/auto-pause-setting";
import {
  loadActive,
  saveActive,
  clearActive,
  type ActivePersisted,
} from "@/lib/activity-storage";

export type TrackPoint = { lat: number; lng: number; ts: number; alt?: number; speed?: number };
export type TrackerStatus = "idle" | "tracking" | "paused" | "saving";

/**
 * O rastreador vive na RAIZ do app (ActivityTrackerProvider), não na tela de
 * gravação. Antes ele morava na tela: ao sair dela (Início, chat, tocar numa
 * notificação) o hook desmontava e desligava o GPS nativo e a notificação de
 * "Rastreamento ativo" — a gravação parava até a pessoa voltar. Agora a
 * gravação segue enquanto o app existir, em qualquer tela (como no Strava).
 */
type ActivityTracker = ReturnType<typeof useActivityTrackerCore>;
const ActivityTrackerContext = createContext<ActivityTracker | null>(null);

export function ActivityTrackerProvider({ children }: { children: ReactNode }) {
  const tracker = useActivityTrackerCore();
  return createElement(ActivityTrackerContext.Provider, { value: tracker }, children);
}

export function useActivityTracker(): ActivityTracker {
  const ctx = useContext(ActivityTrackerContext);
  if (!ctx) throw new Error("useActivityTracker precisa do ActivityTrackerProvider na raiz do app.");
  return ctx;
}

function useActivityTrackerCore() {
  const [status, setStatusState] = useState<TrackerStatus>("idle");
  // Espelho síncrono do status para os callbacks de GPS (que não re-renderizam).
  const statusRef = useRef<TrackerStatus>("idle");
  const setStatus = useCallback((next: TrackerStatus | ((prev: TrackerStatus) => TrackerStatus)) => {
    setStatusState((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      statusRef.current = value;
      return value;
    });
  }, []);
  // Pausa feita pelo usuário (botão). O GPS nativo continua ligado (notificação
  // fica, retomada instantânea), mas as leituras não contam.
  const manualPausedRef = useRef(false);
  // Após retomar, a próxima leitura só vira referência (não soma distância nem
  // tempo do que aconteceu durante a pausa).
  const breakNextRef = useRef(false);
  // Janela das últimas leituras boas (decisão de parada, estilo Strava).
  const stopWindowRef = useRef<WindowSample[]>([]);
  // Última leitura boa (base do tempo em movimento) e quando chegou (relógio).
  const prevGoodRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const lastGoodWallRef = useRef(0);
  // Última leitura mostrou o aparelho parado: o relógio da tela não "adianta".
  const standingStillRef = useRef(false);
  // Trajeto de reserva: leituras com precisão até 30 m, a cada 10 m. Só é
  // usado ao finalizar se o GPS ficou fraco o tempo todo e o trajeto normal
  // não tem 2 pontos (antes a atividade era descartada como "muito curta").
  const rawTrailRef = useRef<TrackPoint[]>([]);
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [distance, setDistance] = useState(0);
  const [duration, setDuration] = useState(0);
  const [elevationGain, setElevationGain] = useState(0);
  // Estado observável de pausa automática (Requirement 3): espelha
  // `autoPausedRef` de forma reativa para a UI distinguir o auto-pause
  // (por inatividade) da pausa manual. Ação manual sempre tem precedência.
  const [autoPaused, setAutoPaused] = useState(false);
  // Velocidade instantânea suavizada (m/s) e estado de qualidade do sinal de
  // GPS, expostos para a UI (spec rastreamento-preciso-gps, Req 4 e 6).
  const [smoothedSpeed, setSmoothedSpeed] = useState<number | null>(null);
  const [gpsSignalState, setGpsSignalState] = useState<GpsSignalState>("aquisitando");
  // Aquecimento do GPS durante a tela de calibração (antes do start): lê a
  // posição só para medir o sinal, sem gravar pontos.
  const [warmingUp, setWarmingUp] = useState(false);
  // Meta de precisão da calibração (padrão de mercado ~25 m). A gravação
  // continua validando cada ponto com o limiar do perfil da atividade.
  const WARMUP_GOOD_ACCURACY_M = 25;
  const warmListenerRef = useRef<{ remove: () => void | Promise<void> } | null>(null);
  const warmWatchIdRef = useRef<number | null>(null);
  // ID do registro no Supabase + tipo de atividade, persistidos junto
  // com o estado para sobreviver à navegação entre telas.
  const activityIdRef = useRef<string | null>(null);
  const activityTypeRef = useRef<string | null>(null);
  // Epoch (ms) do início da atividade — base do Tempo Total (Elapsed_Time),
  // imune à suspensão do timer. Preservado por todo o ciclo (não zera em
  // pause/resume). Persistido/reidratado; ausência (registros antigos) →
  // deriva do span dos pontos.
  const startedAtRef = useRef<number | null>(null);
  const [currentPos, setCurrentPos] = useState<TrackPoint | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pointsRef = useRef<TrackPoint[]>([]);
  const distanceRef = useRef(0);
  const durationRef = useRef(0);
  const elevationGainRef = useRef(0);
  // Estado do acumulador puro de elevation gain (suavização + histerese com
  // threshold de 10m, método Strava sem barômetro). Ver src/lib/elevation-gain.ts.
  const elevationStateRef = useRef<ElevationGainState>(createElevationGainState());
  // Handle do listener nativo `locationUpdate` (Native_Location_Tracking_Module),
  // usado apenas quando `Capacitor.isNativePlatform()` é `true` (Requirement 2.5).
  const nativeListenerRef = useRef<PluginListenerHandle | null>(null);
  // Estado do Location_Persistence_Checkpoint (Requirement 3.1): quando/onde
  // ocorreu o último checkpoint, independente da fonte dos pontos.
  const lastCheckpointTsRef = useRef(Date.now());
  const lastCheckpointDistanceRef = useRef(0);
  // Auto-pause: timestamp do último ponto com deslocamento > 2m
  const lastMovementTsRef = useRef(Date.now());
  // Flag para distinguir auto-pause (por inatividade) de pause manual
  const autoPausedRef = useRef(false);
  // Point_Validation: última Accepted_Point (referência de validação). Só é
  // atualizada quando uma amostra é aceita (Req 2.7/3.6). Substitui o uso de
  // pointsRef[last] como referência.
  const lastAcceptedRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  // Janela curta de Accepted_Points para a Smoothed_Speed (Req 4.2).
  const speedWindowRef = useRef<SpeedWindowPoint[]>([]);
  // Janela de acurácias recentes + timestamp da última amostra recebida
  // (qualquer amostra, aceita ou não), para o GPS_Signal_State (Req 6).
  const signalAccuraciesRef = useRef<number[]>([]);
  const lastSampleTsRef = useRef(0);

  const [hasOrphan, setHasOrphan] = useState(false);
  const [orphanUnrecoverable, setOrphanUnrecoverable] = useState(false);
  // Requirement 2.7: revogação da permissão de localização em segundo
  // plano enquanto uma User_Activity está `in_progress` — interrompe a
  // captura de novos pontos sem descartar os já persistidos, e informa o
  // usuário via este estado (consumido por `atividade.rastrear.tsx`).
  const [revokedDuringTracking, setRevokedDuringTracking] = useState(false);
  const permissionRevokedListenerRef = useRef<PluginListenerHandle | null>(null);
  // Flag para evitar re-restauração — o efeito de restauração só roda uma vez.
  const restoredRef = useRef(false);

  const persist = useCallback((nextStatus: TrackerStatus) => {
    const payload: ActivePersisted = {
      points: pointsRef.current,
      distance: distanceRef.current,
      duration: durationRef.current,
      elevationGain: elevationGainRef.current,
      status: nextStatus,
      updatedAt: Date.now(),
      activityId: activityIdRef.current,
      activityType: activityTypeRef.current,
      startedAt: startedAtRef.current,
      manualPaused: manualPausedRef.current,
    };
    void saveActive(payload);
  }, []);

  // Requirement 2.7: registra o listener `permissionRevoked` do
  // Native_Location_Tracking_Module. Quando a permissão de localização em
  // segundo plano é revogada enquanto o rastreamento está ativo, interrompe
  // a captura de novos pontos (sem descartar/resetar pointsRef/distanceRef,
  // preservando o que já foi capturado) e expõe `revokedDuringTracking`
  // para a UI informar o usuário.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    LocationTracking.addListener("permissionRevoked", () => {
      if (cancelled) return;
      void LocationTracking.stopTracking();
      if (nativeListenerRef.current) {
        nativeListenerRef.current.remove();
        nativeListenerRef.current = null;
      }
      setRevokedDuringTracking(true);
      setStatus((prev) => (prev === "tracking" ? "paused" : prev));
      persist("paused");
    }).then((handle) => {
      if (cancelled) {
        handle.remove();
        return;
      }
      permissionRevokedListenerRef.current = handle;
    });
    return () => {
      cancelled = true;
      permissionRevokedListenerRef.current?.remove();
      permissionRevokedListenerRef.current = null;
    };
  }, [persist]);

  const stopWatch = () => {
    // Requirement 2.5: seleção exclusiva de estratégia de localização —
    // dentro do Outlife_Native_Shell, interrompe o Native_Location_Tracking_Module;
    // fora do shell, mantém o comportamento já existente via Web Geolocation API.
    if (Capacitor.isNativePlatform()) {
      void LocationTracking.stopTracking();
      if (nativeListenerRef.current) {
        nativeListenerRef.current.remove();
        nativeListenerRef.current = null;
      }
      return;
    }
    if (watchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  // Caminho único de processamento de uma amostra de localização (web ou
  // nativa), spec rastreamento-preciso-gps. Aplica Point_Validation antes de
  // acumular distância/trajeto/elevação; a posição do mapa (currentPos) é
  // sempre atualizada, mesmo quando a amostra é rejeitada (Req 3.7).
  const ingestSample = useCallback((sample: RawSample) => {
    // Registra a chegada da amostra para o GPS_Signal_State (Req 6), qualquer
    // que seja o destino da validação.
    lastSampleTsRef.current = Date.now();
    if (sample.accuracy != null && Number.isFinite(sample.accuracy)) {
      signalAccuraciesRef.current = pushAccuracy(signalAccuraciesRef.current, sample.accuracy);
    }

    // Posição exibida no mapa acompanha o usuário sempre (Req 3.7), inclusive
    // pausado.
    const displayPt: TrackPoint = {
      lat: sample.lat,
      lng: sample.lng,
      ts: sample.ts,
      alt: sample.altitude ?? undefined,
      speed: sample.speed ?? undefined,
    };
    setCurrentPos(displayPt);

    // Pausa manual (ou fora de gravação): nada conta.
    const st = statusRef.current;
    if (manualPausedRef.current || st === "idle" || st === "saving") return;

    const type = activityTypeRef.current;
    const baseProfile = getProfile(type as ActivityType | null);
    const acc = sample.accuracy;
    // Para TEMPO e decisão de parada vale uma precisão mais folgada (sinal
    // fraco no iPhone fica entre 15 e 30 m); a DISTÂNCIA continua exigindo o
    // limite da modalidade (validatePoint, mais abaixo).
    if (acc == null || !Number.isFinite(acc) || acc > TIMING_MAX_ACCURACY_M) return;
    const sensorSpeed = sample.speed != null && Number.isFinite(sample.speed) && sample.speed >= 0 ? sample.speed : null;

    const good = { lat: sample.lat, lng: sample.lng, ts: sample.ts };
    lastGoodWallRef.current = Date.now();

    // Retomada da pausa manual: esta leitura só vira o novo ponto de partida.
    if (breakNextRef.current) {
      breakNextRef.current = false;
      prevGoodRef.current = good;
      stopWindowRef.current = [{ ...good, accuracy: acc, credited: 0, speed: sensorSpeed }];
      if (acc <= baseProfile.maxAccuracyMeters) lastAcceptedRef.current = good;
      speedWindowRef.current = [];
      return;
    }

    {
      const trail = rawTrailRef.current;
      const lastRaw = trail[trail.length - 1];
      if (!lastRaw || haversineMeters(lastRaw, good) >= 10) {
        rawTrailRef.current = [...trail, { ...good, alt: sample.altitude ?? undefined }];
      }
    }

    // 1) Tempo em movimento pelos horários das leituras (não por cronômetro em
    // JS, que congela com o app em 2º plano). Assim o tempo da tela e o salvo
    // são o mesmo número.
    const prevGood = prevGoodRef.current;
    let credited = 0;
    const autoPauseOn = isAutoPauseEnabled();
    if (prevGood && !autoPausedRef.current) {
      const dtSec = (good.ts - prevGood.ts) / 1000;
      if (!autoPauseOn) {
        // Pausa automática desligada: conta todo o tempo da gravação (leituras
        // de até 1 min de intervalo).
        credited = dtSec > 0 && dtSec <= 60 ? dtSec : movingCredit(prevGood, good, type);
      } else {
        credited = movingCredit(prevGood, good, type);
        // O próprio GPS diz que está parado: não credita (o cronômetro não sobe
        // parado para depois voltar atrás).
        if (dtSec <= 10 && reportsStandingStill(sensorSpeed, type)) credited = 0;
      }
      standingStillRef.current = autoPauseOn && reportsStandingStill(sensorSpeed, type);
      durationRef.current += credited;
    }
    prevGoodRef.current = good;
    if (sample.ts > (prevGood?.ts ?? 0)) {
      stopWindowRef.current = trimWindow(
        [...stopWindowRef.current, { ...good, accuracy: acc, credited, speed: sensorSpeed }],
        sample.ts,
      );
    }

    // 2) Parado ou em movimento? Velocidade do GPS + deslocamento em 15 s
    // (estilo Strava: só pausa com a pessoa realmente parada).
    const win = stopWindowRef.current;
    const radius = stopRadiusFor(type, win.map((w) => w.accuracy));
    const stationary = autoPauseOn && isStationary(win, radius, type);
    if (stationary && !autoPausedRef.current) {
      // Confirmou parada: os 15 s parados não contam como movimento.
      durationRef.current = Math.max(0, durationRef.current - creditedInWindow(win));
      for (const w of win) w.credited = 0;
      autoPausedRef.current = true;
      setAutoPaused(true);
      setStatus("paused");
      setSmoothedSpeed(0);
      persist("paused");
    } else if (!stationary && autoPausedRef.current) {
      // Voltou a se mover: conta o trecho desde a última leitura.
      autoPausedRef.current = false;
      setAutoPaused(false);
      setStatus("tracking");
      if (prevGood) durationRef.current += movingCredit(prevGood, good, type);
    }
    setDuration(Math.round(durationRef.current));

    // 3) Trajeto e distância: só em movimento, e com deslocamento mínimo maior
    // quando o GPS está impreciso (evita somar o "tremor").
    if (autoPausedRef.current) return;
    if (acc > baseProfile.maxAccuracyMeters) return;
    const profile = {
      ...baseProfile,
      minDistanceMeters: Math.max(baseProfile.minDistanceMeters, acc * 0.5),
    };
    const res = validatePoint(
      sample,
      { lastAccepted: lastAcceptedRef.current },
      profile,
      MISSING_ACCURACY_POLICY,
    );
    if (!res.accepted) return;

    const prev = lastAcceptedRef.current;
    const acceptedPt: TrackPoint = {
      lat: sample.lat,
      lng: sample.lng,
      ts: sample.ts,
      alt: sample.altitude ?? undefined,
      speed: sample.speed ?? undefined,
    };

    if (prev) {
      distanceRef.current += haversineMeters(prev, acceptedPt);
      setDistance(distanceRef.current);
      // Elevation gain (altimetria) — método Strava para GPS sem barômetro
      // (`src/lib/elevation-gain.ts`).
      const nextElevState = pushElevationSample(elevationStateRef.current, {
        altitude: sample.altitude,
        accuracy: sample.accuracy,
      });
      if (nextElevState.gain !== elevationStateRef.current.gain) {
        elevationGainRef.current = nextElevState.gain;
        setElevationGain(nextElevState.gain);
      }
      elevationStateRef.current = nextElevState;
    }

    lastMovementTsRef.current = Date.now();
    lastAcceptedRef.current = good;
    pointsRef.current = [...pointsRef.current, acceptedPt];
    setPoints(pointsRef.current);
    speedWindowRef.current = pushWindow(speedWindowRef.current, acceptedPt);
  }, [persist, setStatus]);

  const startWatch = useCallback(() => {
    // Requirement 2.5: dentro do Outlife_Native_Shell, a captura usa o
    // Native_Location_Tracking_Module; fora dele, a Web Geolocation API.
    // Ambas as fontes alimentam o mesmo `ingestSample` (caminho único).
    if (Capacitor.isNativePlatform()) {
      void LocationTracking.startTracking({ minIntervalMs: 1000, minDistanceMeters: 1 });
      void LocationTracking.addListener("locationUpdate", (point) => {
        ingestSample({
          lat: point.lat,
          lng: point.lng,
          ts: point.ts,
          accuracy: point.accuracy,
          // Plugin nativo usa -1 para indisponível; normaliza para null.
          altitude: point.altitude != null && point.altitude >= 0 ? point.altitude : null,
          speed: point.speed != null && point.speed >= 0 ? point.speed : null,
        });
      }).then((handle) => {
        nativeListenerRef.current = handle;
      });
      return;
    }

    if (!("geolocation" in navigator)) return;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        ingestSample({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          ts: pos.timestamp,
          accuracy: pos.coords.accuracy ?? null,
          altitude: pos.coords.altitude ?? null,
          speed: pos.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : null,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setPermissionDenied(true);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
    );
  }, [ingestSample]);

  // Atualiza a tela 1x/s. O tempo em movimento é calculado pelos horários das
  // leituras de GPS (ingestSample); este relógio só suaviza a exibição entre
  // uma leitura e outra (no máximo 3 s à frente da última leitura boa).
  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      const moving =
        statusRef.current === "tracking" && !autoPausedRef.current && !manualPausedRef.current;
      const ahead = moving && !standingStillRef.current && lastGoodWallRef.current
        ? Math.min(3, Math.max(0, (Date.now() - lastGoodWallRef.current) / 1000))
        : 0;
      setDuration(Math.round(durationRef.current + ahead));
    }, 1000);
  }, []);

  // Restauração automática: ao montar o componente, se há atividade salva
  // ("tracking"/"paused"), restaura e retoma automaticamente sem pausar.
  // O GPS nativo continua em segundo plano. O Moving_Time (duration) é
  // restaurado EXATAMENTE como persistido (não soma tempo de relógio — ver
  // comentário dentro do efeito); o tempo total fora da tela é refletido no
  // Tempo Total (Elapsed_Time), derivado de `startedAt`→agora.
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    loadActive().then((p) => {
      if (!p) return;
      if ("corrupted" in p) {
        setOrphanUnrecoverable(true);
        setHasOrphan(true);
        return;
      }
      if (p.status === "tracking" || p.status === "paused") {
        // BUG CORRIGIDO (registros incoerentes — ex.: 7h "em movimento" para
        // 1,87 km, velocidade média 0,3 km/h): o Moving_Time (duration) NÃO
        // pode crescer com tempo de RELÓGIO na restauração. Antes somávamos
        // `Date.now() - updatedAt` ao `duration` quando o status salvo era
        // "tracking"; se o app ficou horas em 2º plano/aberto parado sem
        // movimento real, o Moving_Time inflava até quase o Tempo Total,
        // destruindo a velocidade média e o ritmo. O tempo decorrido fora da
        // tela pertence ao Tempo Total (Elapsed_Time, derivado de
        // `startedAt`→agora em `elapsedTotalSeconds`), nunca ao Moving_Time.
        // O Moving_Time só avança via `setInterval` enquanto há movimento (o
        // auto-pause para o timer na inatividade). Logo, restauramos o
        // `duration` persistido EXATAMENTE como estava, sem somar relógio.
        const restoredDuration = p.duration;

        // Recupera o ganho de elevação persistido. O campo é opcional em
        // registros antigos (retrocompat) e ainda pode não existir no tipo
        // `ActivePersisted` neste momento (adicionado pela task 3.1), por
        // isso o acesso é defensivo, tratando ausência como 0.
        const restoredElevationGain =
          (p as { elevationGain?: number }).elevationGain ?? 0;

        pointsRef.current = p.points;
        distanceRef.current = p.distance;
        durationRef.current = restoredDuration;
        elevationGainRef.current = restoredElevationGain;
        // Reidrata o acumulador de elevação a partir das altitudes dos pontos
        // restaurados (para o vale/janela ficarem coerentes ao continuar),
        // mas fixa o `gain` no valor persistido (fonte de verdade do total).
        {
          let st = createElevationGainState();
          for (const pt of p.points) {
            if (pt.alt != null) st = pushElevationSample(st, { altitude: pt.alt });
          }
          elevationStateRef.current = { ...st, gain: restoredElevationGain };
        }
        activityIdRef.current = p.activityId ?? null;
        activityTypeRef.current = p.activityType ?? null;
        // Reidrata o início da atividade (Tempo Total). Registros antigos sem
        // `startedAt` derivam do timestamp do 1º ponto; se nem isso houver,
        // fica null e o cálculo cai no span dos pontos.
        startedAtRef.current =
          (p as { startedAt?: number | null }).startedAt ?? p.points[0]?.ts ?? null;
        // Reidrata a referência de validação do último ponto persistido (só
        // Accepted_Points), evitando salto artificial ao retomar (Req 7.4/7.5).
        const lastPt = p.points[p.points.length - 1];
        lastAcceptedRef.current = lastPt
          ? { lat: lastPt.lat, lng: lastPt.lng, ts: lastPt.ts }
          : null;
        speedWindowRef.current = p.points.slice(-5).map((pt) => ({ lat: pt.lat, lng: pt.lng, ts: pt.ts }));
        signalAccuraciesRef.current = [];
        lastSampleTsRef.current = Date.now();
        setPoints(p.points);
        setDistance(p.distance);
        setDuration(restoredDuration);
        setElevationGain(restoredElevationGain);
        // Base do tempo em movimento: o trecho entre o último ponto salvo e a
        // próxima leitura só conta se a pessoa de fato se deslocou.
        prevGoodRef.current = lastPt ? { lat: lastPt.lat, lng: lastPt.lng, ts: lastPt.ts } : null;
        stopWindowRef.current = []; rawTrailRef.current = [];
        lastGoodWallRef.current = 0;
        // Pausa manual continua pausada ao reabrir o app.
        manualPausedRef.current = p.manualPaused === true;
        breakNextRef.current = p.manualPaused === true;
        autoPausedRef.current = false;
        setAutoPaused(false);
        setStatus(manualPausedRef.current ? "paused" : "tracking");
        startWatch();
        startTimer();
        return;
      }
      if (p.points.length > 0) {
        setHasOrphan(true);
      }
    });
  }, [startWatch, startTimer]);

  // Aquece o GPS na tela de calibração: pede permissão, lê posições e
  // alimenta só o GPS_Signal_State (nenhum ponto é gravado). Sem isso o sinal
  // ficava em "Buscando" para sempre, pois o watch só começava no `start()`.
  const warmUp = useCallback(async () => {
    if (warmListenerRef.current || warmWatchIdRef.current != null) return;
    signalAccuraciesRef.current = [];
    lastSampleTsRef.current = Date.now();
    lastAcceptedRef.current = null;
    setGpsSignalState("aquisitando");
    setWarmingUp(true);
    const onSample = (lat: number, lng: number, ts: number, accuracy: number | null) => {
      lastSampleTsRef.current = Date.now();
      if (accuracy != null && Number.isFinite(accuracy) && accuracy >= 0) {
        signalAccuraciesRef.current = pushAccuracy(signalAccuraciesRef.current, accuracy);
      }
      setCurrentPos({ lat, lng, ts });
    };
    try {
      if (Capacitor.isNativePlatform()) {
        const current = await LocationTracking.checkBackgroundPermission();
        let granted = current.granted;
        if (!granted) granted = (await LocationTracking.requestBackgroundPermission()).granted;
        if (!granted) {
          setPermissionDenied(true);
          setWarmingUp(false);
          return;
        }
        warmListenerRef.current = await LocationTracking.addListener("locationUpdate", (p) =>
          onSample(p.lat, p.lng, p.ts, p.accuracy),
        );
        await LocationTracking.startTracking({ minIntervalMs: 1000, minDistanceMeters: 1 });
        return;
      }
      if (!("geolocation" in navigator)) return;
      warmWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => onSample(pos.coords.latitude, pos.coords.longitude, pos.timestamp, pos.coords.accuracy ?? null),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) setPermissionDenied(true);
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
      );
    } catch {
      // Falha no aquecimento não bloqueia: o usuário ainda pode iniciar.
    }
  }, []);

  // `keepNative`: ao passar direto para o start(), mantém o GPS nativo ligado.
  const endWarmUp = useCallback((keepNative = false) => {
    warmListenerRef.current?.remove();
    warmListenerRef.current = null;
    if (warmWatchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(warmWatchIdRef.current);
      warmWatchIdRef.current = null;
    }
    // Nunca desliga o GPS de uma gravação em andamento.
    const recording = statusRef.current === "tracking" || statusRef.current === "paused";
    if (!keepNative && !recording && Capacitor.isNativePlatform()) void LocationTracking.stopTracking();
    setWarmingUp(false);
  }, []);

  // Retorna `true` quando o rastreamento de fato iniciou (status passou a
  // "tracking"), ou `false` quando bloqueado por permissão negada (nesse
  // caso `permissionDenied` já fica exposto para a UI exibir o aviso
  // específico — não é uma condição de exceção). Qualquer outra falha
  // (ex.: erro do plugin nativo) propaga via `throw`, para o chamador
  // distinguir "não iniciou por falta de permissão" (esperado) de "não
  // iniciou por um erro inesperado" (deve mostrar mensagem de erro).
  const start = useCallback(async (): Promise<boolean> => {
    // Requirement 2.6: dentro do Outlife_Native_Shell, checa a permissão de
    // localização em segundo plano antes de iniciar o rastreamento; se não
    // concedida, solicita, e se ainda não concedida, bloqueia o início e
    // expõe `permissionDenied` para a UI exibir a mensagem explicativa —
    // consistente com o tratamento já existente para a Web Geolocation API.
    if (Capacitor.isNativePlatform()) {
      const current = await LocationTracking.checkBackgroundPermission();
      let granted = current.granted;
      if (!granted) {
        const requested = await LocationTracking.requestBackgroundPermission();
        granted = requested.granted;
      }
      if (!granted) {
        setPermissionDenied(true);
        return false;
      }
    }

    setPermissionDenied(false);
    setRevokedDuringTracking(false);
    setHasOrphan(false);
    void clearActive();
    pointsRef.current = [];
    distanceRef.current = 0;
    durationRef.current = 0;
    elevationGainRef.current = 0;
    elevationStateRef.current = createElevationGainState();
    lastCheckpointTsRef.current = Date.now();
    lastCheckpointDistanceRef.current = 0;
    lastMovementTsRef.current = Date.now();
    startedAtRef.current = Date.now();
    autoPausedRef.current = false;
    setAutoPaused(false);
    manualPausedRef.current = false;
    breakNextRef.current = false;
    prevGoodRef.current = null;
    stopWindowRef.current = []; rawTrailRef.current = [];
    lastGoodWallRef.current = 0;
    // Reset da filtragem/velocidade/sinal (spec rastreamento-preciso-gps).
    lastAcceptedRef.current = null;
    speedWindowRef.current = [];
    signalAccuraciesRef.current = [];
    lastSampleTsRef.current = Date.now();
    setSmoothedSpeed(null);
    setGpsSignalState("aquisitando");
    setPoints([]);
    setDistance(0);
    setDuration(0);
    setElevationGain(0);
    setStatus("tracking");
    startWatch();
    startTimer();
    // Persiste imediatamente para que, se o usuário navegar para outro menu
    // antes do primeiro checkpoint (10s/50m), o estado "tracking" já
    // esteja salvo e possa ser restaurado ao voltar.
    persist("tracking");
    return true;
  }, [startTimer, startWatch]);

  // Pausa manual: o GPS nativo CONTINUA ligado (notificação de rastreamento
  // fica visível e a retomada é instantânea), mas nada conta até retomar.
  const pause = useCallback(() => {
    manualPausedRef.current = true;
    // Ação manual tem precedência sobre o auto-pause (Requirement 3.4/3.5).
    autoPausedRef.current = false;
    setAutoPaused(false);
    setStatus("paused");
    setSmoothedSpeed(0);
    setDuration(Math.round(durationRef.current));
    persist("paused");
  }, [persist, setStatus]);

  const resume = useCallback(() => {
    manualPausedRef.current = false;
    // Ação manual tem precedência sobre o auto-pause (Requirement 3.5).
    autoPausedRef.current = false;
    setAutoPaused(false);
    // O que andou durante a pausa não entra (nem distância, nem tempo).
    breakNextRef.current = true;
    setStatus("tracking");
    if (Capacitor.isNativePlatform() ? !nativeListenerRef.current : watchIdRef.current == null) {
      startWatch();
    }
    startTimer();
    persist("tracking");
  }, [persist, setStatus, startTimer, startWatch]);

  const discard = useCallback(() => {
    stopWatch();
    stopTimer();
    // Ação manual tem precedência sobre o auto-pause (Requirement 3.5).
    autoPausedRef.current = false;
    setAutoPaused(false);
    pointsRef.current = [];
    distanceRef.current = 0;
    durationRef.current = 0;
    elevationGainRef.current = 0;
    startedAtRef.current = null;
    elevationStateRef.current = createElevationGainState();
    lastAcceptedRef.current = null;
    speedWindowRef.current = [];
    signalAccuraciesRef.current = [];
    setPoints([]);
    setDistance(0);
    setDuration(0);
    setElevationGain(0);
    setSmoothedSpeed(null);
    setGpsSignalState("aquisitando");
    manualPausedRef.current = false;
    breakNextRef.current = false;
    prevGoodRef.current = null;
    stopWindowRef.current = []; rawTrailRef.current = [];
    // O rastreador vive na raiz: limpa o tipo para o seletor abrir de novo.
    activityTypeRef.current = null;
    activityIdRef.current = null;
    setStatus("idle");
    setHasOrphan(false);
    setOrphanUnrecoverable(false);
    void clearActive();
  }, [setStatus]);

  const restoreOrphan = useCallback(async () => {
    const p = await loadActive();
    // Dados corrompidos (Requirement 3.4) nunca são restaurados — a UI só
    // deve oferecer descartar nesse caso (orphanUnrecoverable).
    if (!p || "corrupted" in p) return;
    pointsRef.current = p.points;
    distanceRef.current = p.distance;
    durationRef.current = p.duration;
    setPoints(p.points);
    setDistance(p.distance);
    setDuration(p.duration);
    activityIdRef.current = p.activityId ?? activityIdRef.current;
    activityTypeRef.current = p.activityType ?? activityTypeRef.current;
    startedAtRef.current = p.startedAt ?? p.points[0]?.ts ?? null;
    const lastPt = p.points[p.points.length - 1];
    lastAcceptedRef.current = lastPt ? { lat: lastPt.lat, lng: lastPt.lng, ts: lastPt.ts } : null;
    prevGoodRef.current = lastAcceptedRef.current;
    // Recuperada como pausa manual: ao retomar, começa do ponto atual.
    manualPausedRef.current = true;
    breakNextRef.current = true;
    setStatus("paused");
    setHasOrphan(false);
    setOrphanUnrecoverable(false);
  }, []);

  const finalize = useCallback(() => {
    // Antes de qualquer coisa, grava tudo no aparelho como "pausada": se o app
    // fechar ou o envio falhar no meio do salvamento, a atividade volta inteira.
    manualPausedRef.current = true;
    breakNextRef.current = true;
    persist("paused");
    stopWatch();
    stopTimer();
    // Ação manual tem precedência sobre o auto-pause (Requirement 3.5).
    autoPausedRef.current = false;
    setAutoPaused(false);
    setStatus("saving");
    // GPS fraco o tempo todo: usa o trajeto de reserva (precisão até 30 m).
    let pts = pointsRef.current;
    let distanceFinal = distanceRef.current;
    if (pts.length < 2 && rawTrailRef.current.length >= 2) {
      pts = rawTrailRef.current;
      distanceFinal = 0;
      for (let i = 1; i < pts.length; i++) distanceFinal += haversineMeters(pts[i - 1], pts[i]);
    }
    const route: GeoJSON.LineString | null =
      pts.length >= 2
        ? {
            type: "LineString",
            coordinates: pts.map((p) => [p.lng, p.lat]),
          }
        : null;
    // Tempo Total (Elapsed_Time): relógio do início ao fim, contando paradas.
    const elapsedFinal = elapsedTotalSeconds(startedAtRef.current, Date.now(), pts);
    // O tempo em movimento é o MESMO que estava na tela: somado pelos horários
    // das leituras, sem as paradas (auto-pausa) e sem a pausa manual.
    const durationFinal = Math.min(Math.round(durationRef.current), elapsedFinal);
    return {
      route,
      distance: distanceFinal,
      duration: durationFinal,
      elapsed: elapsedFinal,
      points: pts,
      elevationGain: elevationGainRef.current,
    };
  }, [persist, setStatus]);

  /**
   * O salvamento falhou e a atividade NÃO ficou guardada na fila: volta para
   * "pausada" com tudo o que foi gravado. A pessoa pode tentar de novo ou
   * continuar a atividade. Nunca apaga dados.
   */
  const restoreAfterFailedSave = useCallback(() => {
    manualPausedRef.current = true;
    breakNextRef.current = true;
    autoPausedRef.current = false;
    setAutoPaused(false);
    setStatus("paused");
    setSmoothedSpeed(0);
    persist("paused");
  }, [persist, setStatus]);

  const reset = useCallback(() => {
    pointsRef.current = [];
    distanceRef.current = 0;
    durationRef.current = 0;
    elevationGainRef.current = 0;
    startedAtRef.current = null;
    elevationStateRef.current = createElevationGainState();
    lastAcceptedRef.current = null;
    speedWindowRef.current = [];
    signalAccuraciesRef.current = [];
    setPoints([]);
    setDistance(0);
    setDuration(0);
    setElevationGain(0);
    setSmoothedSpeed(null);
    setGpsSignalState("aquisitando");
    manualPausedRef.current = false;
    breakNextRef.current = false;
    prevGoodRef.current = null;
    stopWindowRef.current = []; rawTrailRef.current = [];
    activityTypeRef.current = null;
    activityIdRef.current = null;
    autoPausedRef.current = false;
    setAutoPaused(false);
    setStatus("idle");
    void clearActive();
  }, [setStatus]);

  // Location_Persistence_Checkpoint: dispara a cada 10s ou 50m percorridos
  // (shouldCheckpoint, Requirement 3.1), independente da fonte dos pontos
  // (Web Geolocation API ou Native_Location_Tracking_Module).
  useEffect(() => {
    if (status !== "tracking" || points.length === 0) return;
    const now = Date.now();
    if (
      shouldCheckpoint({
        lastCheckpointTs: lastCheckpointTsRef.current,
        lastCheckpointDistanceAccum: lastCheckpointDistanceRef.current,
        nowTs: now,
        distanceAccum: distanceRef.current,
      })
    ) {
      lastCheckpointTsRef.current = now;
      lastCheckpointDistanceRef.current = distanceRef.current;
      persist("tracking");
    }
  }, [points.length, status, persist]);

  // Auto-pause: se o usuário não se moveu > 2m nos últimos 15 segundos,
  // pausa o timer automaticamente (como o Strava). O GPS continua captando
  // pontos — ao detectar movimento novamente, retoma o timer
  // automaticamente (ver lógica em startWatch acima).
  // A auto-pausa por parada é decidida em ingestSample (deslocamento em 15 s).
  // Aqui só o caso sem leituras boas (túnel, sinal perdido): o tempo para de
  // contar e a tela mostra pausa; volta sozinho quando o sinal retorna e a
  // pessoa estiver se movendo.
  useEffect(() => {
    if (status !== "tracking") return;
    const interval = setInterval(() => {
      if (manualPausedRef.current || autoPausedRef.current) return;
      if (!isAutoPauseEnabled()) return;
      const last = lastGoodWallRef.current;
      if (last && Date.now() - last >= NO_SIGNAL_PAUSE_MS) {
        autoPausedRef.current = true;
        setAutoPaused(true);
        setStatus("paused");
        setSmoothedSpeed(0);
        persist("paused");
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [status, persist, setStatus]);

  // Recálculo de Smoothed_Speed e GPS_Signal_State a cada 1s (spec
  // rastreamento-preciso-gps, Req 4 e 6). Evita re-render por ponto e aplica
  // as janelas de validade (SPEED_STALE_MS / NO_SIGNAL_TIMEOUT_MS).
  useEffect(() => {
    if ((status === "idle" || status === "saving") && !warmingUp) {
      setSmoothedSpeed(null);
      return;
    }
    const interval = setInterval(() => {
      const now = Date.now();
      // Durante pausa (manual ou auto), exibe velocidade zero (Req 4.4/4.5).
      if (status === "paused" || autoPausedRef.current) {
        setSmoothedSpeed(0);
      } else {
        setSmoothedSpeed(computeSmoothedSpeed(speedWindowRef.current, now));
      }
      // Calibração (antes do start): sinal derivado só da acurácia recebida.
      // Não exige ponto aceito nem amostras contínuas — parado, o iOS quase
      // não envia novas leituras (filtro de distância).
      if (warmingUp && (status === "idle" || status === "saving")) {
        const accs = signalAccuraciesRef.current;
        setGpsSignalState(
          accs.length === 0
            ? "aquisitando"
            : Math.min(...accs) <= WARMUP_GOOD_ACCURACY_M
              ? "bom"
              : "fraco",
        );
        return;
      }
      const profile = getProfile(activityTypeRef.current as ActivityType | null);
      setGpsSignalState(
        deriveGpsSignal({
          recentAccuracies: signalAccuraciesRef.current,
          msSinceLastSample: now - lastSampleTsRef.current,
          hasFirstAcceptedPoint: lastAcceptedRef.current != null,
          maxAccuracyMeters: profile.maxAccuracyMeters,
        }),
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [status, warmingUp]);

  useEffect(() => () => {
    warmListenerRef.current?.remove();
    if (warmWatchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(warmWatchIdRef.current);
    }
    stopWatch();
    stopTimer();
  }, []);

  return {
    status,
    points,
    distanceMeters: distance,
    durationSeconds: duration,
    elevationGainMeters: elevationGain,
    autoPaused,
    smoothedSpeedMps: smoothedSpeed,
    gpsSignalState,
    currentPos,
    permissionDenied,
    revokedDuringTracking,
    hasOrphan,
    orphanUnrecoverable,
    activityId: activityIdRef.current,
    activityType: activityTypeRef.current,
    setActivityId: (id: string | null) => { activityIdRef.current = id; },
    setActivityType: (type: string | null) => { activityTypeRef.current = type; },
    start,
    warmUp,
    endWarmUp,
    pause,
    resume,
    finalize,
    restoreAfterFailedSave,
    discard,
    reset,
    restoreOrphan,
  };
}
