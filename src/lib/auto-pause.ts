// Detecção de parada e tempo em movimento no estilo Strava (funções puras).
//
// Strava: o tempo em movimento tira os trechos em que o atleta ficou abaixo de
// uma velocidade-limite por mais de 15 s; a auto-pausa só entra quando a pessoa
// está realmente parada. Aqui a parada é decidida pelo DESLOCAMENTO dentro de
// uma janela de 15 s (e não ponto a ponto): parado, o GPS "treme" alguns metros
// em direções aleatórias, mas o deslocamento líquido na janela fica pequeno.
import { haversineMeters } from "@/lib/haversine";
import { movingMinSpeedFor } from "@/lib/activity-duration";

export type WindowSample = { lat: number; lng: number; ts: number; accuracy: number | null; credited: number };

/** Janela usada para decidir parada (ms). */
export const STOP_WINDOW_MS = 15_000;
/** Intervalo entre leituras até o qual o tempo conta direto como movimento (s). */
export const CONTINUOUS_GAP_S = 10;
/** Sem leitura boa por este tempo (ms), considera parado (túnel, sem sinal). */
export const NO_SIGNAL_PAUSE_MS = 20_000;

/** Raio (m) dentro do qual a pessoa é considerada parada, por modalidade. */
const STOP_RADIUS: Record<string, { base: number; cap: number }> = {
  caminhada: { base: 5, cap: 8 },
  trilha: { base: 4, cap: 6 },
  escalada: { base: 3, cap: 5 },
  corrida: { base: 10, cap: 12 },
  pedalada: { base: 15, cap: 20 },
  natacao: { base: 5, cap: 10 },
  remo: { base: 8, cap: 12 },
  surf: { base: 5, cap: 10 },
  skate: { base: 10, cap: 14 },
  wakeboard: { base: 15, cap: 20 },
  voo_livre: { base: 15, cap: 20 },
};

/**
 * Raio de parada: base da modalidade, ampliado pela melhor acurácia da janela
 * (com GPS ruim, o tremor é maior), sem passar do teto da modalidade.
 */
export function stopRadiusFor(activityType: string | null | undefined, accuracies: (number | null)[]): number {
  const r = (activityType && STOP_RADIUS[activityType]) || { base: 5, cap: 8 };
  const valid = accuracies.filter((a): a is number => a != null && Number.isFinite(a) && a >= 0);
  const best = valid.length ? Math.min(...valid) : 0;
  return Math.min(r.cap, Math.max(r.base, best));
}

/** Mantém só as amostras dos últimos 30 s (o dobro da janela). */
export function trimWindow(win: WindowSample[], nowTs: number): WindowSample[] {
  return win.filter((s) => nowTs - s.ts <= STOP_WINDOW_MS * 2);
}

/**
 * true quando, nos últimos 15 s, todas as leituras ficaram dentro do raio de
 * parada em torno da leitura mais recente. Sem 15 s de histórico ainda, false.
 */
export function isStationary(win: WindowSample[], radiusM: number): boolean {
  if (win.length < 2) return false;
  const last = win[win.length - 1];
  const start = last.ts - STOP_WINDOW_MS;
  // Precisa de histórico cobrindo a janela inteira.
  if (win[0].ts > start) return false;
  for (let i = win.length - 1; i >= 0; i--) {
    const s = win[i];
    if (haversineMeters(s, last) > radiusM) return false;
    if (s.ts <= start) break;
  }
  return true;
}

/** Segundos creditados nos últimos 15 s (para descontar ao confirmar a parada). */
export function creditedInWindow(win: WindowSample[]): number {
  if (win.length === 0) return 0;
  const start = win[win.length - 1].ts - STOP_WINDOW_MS;
  return win.filter((s) => s.ts > start).reduce((acc, s) => acc + s.credited, 0);
}

/**
 * Segundos de movimento entre duas leituras boas. Intervalo curto conta
 * inteiro; intervalo longo (app em 2º plano, túnel, app reaberto) só conta se
 * a velocidade média do trecho indicar que a pessoa estava se movendo.
 */
export function movingCredit(
  prev: { lat: number; lng: number; ts: number },
  cur: { lat: number; lng: number; ts: number },
  activityType: string | null | undefined,
): number {
  const dt = (cur.ts - prev.ts) / 1000;
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  if (dt <= CONTINUOUS_GAP_S) return dt;
  const d = haversineMeters(prev, cur);
  return d / dt >= movingMinSpeedFor(activityType) ? dt : 0;
}
