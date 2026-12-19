// Matemática do replay/visão 3D do trajeto (funções puras, testadas):
// distância acumulada, ponto em uma distância, rumo, suavização do rumo,
// câmeras (seguir / órbita) e duração do replay.

import { haversineMeters } from "@/lib/haversine";

export type LatLng = { lat: number; lng: number };
export type Pos = LatLng & { bearing: number };

export type Route3D = {
  points: LatLng[];
  /** Distância acumulada (m) até cada ponto. */
  cumulative: number[];
  total: number;
};

/** Normaliza o trajeto: ignora coordenadas inválidas e pontos repetidos seguidos. */
export function buildRoute3D(raw: LatLng[]): Route3D {
  const points: LatLng[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    const last = points[points.length - 1];
    if (last && last.lat === p.lat && last.lng === p.lng) continue;
    points.push({ lat: p.lat, lng: p.lng });
  }
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineMeters(points[i - 1], points[i]));
  }
  return { points, cumulative, total: cumulative[cumulative.length - 1] ?? 0 };
}

/** Rumo (graus, 0 = norte, horário) de a para b. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const toRad = Math.PI / 180;
  const φ1 = a.lat * toRad;
  const φ2 = b.lat * toRad;
  const Δλ = (b.lng - a.lng) * toRad;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
}

/** Posição (e rumo do trecho) a `d` metros do início; fora do trajeto, fica nas pontas. */
export function pointAtDistance(route: Route3D, d: number): Pos {
  const { points, cumulative, total } = route;
  if (points.length === 0) return { lat: 0, lng: 0, bearing: 0 };
  if (points.length === 1) return { ...points[0], bearing: 0 };
  const dist = Math.min(Math.max(d, 0), total);
  // Busca binária do trecho.
  let lo = 0;
  let hi = cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] <= dist) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const seg = cumulative[hi] - cumulative[lo];
  const t = seg > 0 ? (dist - cumulative[lo]) / seg : 0;
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
    bearing: bearingDeg(a, b),
  };
}

/** Rumo olhando alguns metros à frente (câmera mais estável que o rumo do trecho). */
export function lookAheadBearing(route: Route3D, d: number, aheadM = 60): number {
  const here = pointAtDistance(route, d);
  const ahead = pointAtDistance(route, d + aheadM);
  if (ahead.lat === here.lat && ahead.lng === here.lng) return here.bearing;
  return bearingDeg(here, ahead);
}

/** Interpola rumos pelo caminho mais curto (evita giro de 350° para 10°). */
export function smoothBearing(current: number, target: number, factor: number): number {
  let diff = ((target - current + 540) % 360) - 180;
  if (!Number.isFinite(diff)) diff = 0;
  return (current + diff * factor + 360) % 360;
}

export type CameraMode = "seguir" | "orbita" | "livre";

export type CameraPose = { pitch: number; bearing: number; zoom: number };

/** Câmera para o modo escolhido. `elapsedMs` alimenta a órbita. */
export function cameraFor(mode: CameraMode, pos: Pos, elapsedMs: number): CameraPose {
  if (mode === "orbita") {
    return { pitch: 62, bearing: (elapsedMs / 80) % 360, zoom: 15.6 };
  }
  // seguir (e ponto de partida do "livre")
  return { pitch: 66, bearing: pos.bearing, zoom: 16.4 };
}

/** Duração do vídeo 3D exportado (ms): entre 20 e 40 s, cabe no limite de 60 s/30 MB dos posts. */
export function recordingDurationMs(totalMeters: number): number {
  const secs = Math.min(40, Math.max(20, 20 + (totalMeters / 1000) * 1.5));
  return Math.round(secs * 1000);
}

/**
 * Retângulo para desenhar uma imagem src dentro de dst preenchendo tudo
 * (recorta o excesso, como `object-fit: cover`).
 */
export function coverRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { dx: number; dy: number; dw: number; dh: number; scale: number } {
  if (!(srcW > 0) || !(srcH > 0)) return { dx: 0, dy: 0, dw: dstW, dh: dstH, scale: 1 };
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  return { dx: (dstW - dw) / 2, dy: (dstH - dh) / 2, dw, dh, scale };
}

/**
 * Duração do replay em segundos: 25 s para trajetos curtos, até 75 s para
 * muito longos; `speed` (1, 2, 4) divide. Nunca menos de 20 s nem mais de 90 s
 * na velocidade 1.
 */
export function speedMultiplierSeconds(totalMeters: number, speed: number): number {
  const base = Math.min(75, Math.max(25, 25 + (totalMeters / 1000) * 2));
  const secs = base / Math.max(0.25, speed);
  return speed <= 1 ? Math.min(90, Math.max(20, secs)) : secs;
}
