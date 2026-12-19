import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  bearingDeg,
  buildRoute3D,
  cameraFor,
  pointAtDistance,
  smoothBearing,
  speedMultiplierSeconds,
} from "./route-3d";

const line = [
  { lat: -22.0, lng: -43.0 },
  { lat: -22.001, lng: -43.0 },
  { lat: -22.001, lng: -43.001 },
  { lat: -22.002, lng: -43.001 },
];

describe("buildRoute3D", () => {
  it("acumula distância e mantém todos os pontos", () => {
    const r = buildRoute3D(line);
    expect(r.points).toHaveLength(4);
    expect(r.cumulative[0]).toBe(0);
    expect(r.total).toBeGreaterThan(300);
    expect(r.total).toBeLessThan(400);
    for (let i = 1; i < r.cumulative.length; i++) expect(r.cumulative[i]).toBeGreaterThanOrEqual(r.cumulative[i - 1]);
  });
  it("remove pontos repetidos seguidos e descarta coordenadas inválidas", () => {
    const r = buildRoute3D([line[0], line[0], { lat: NaN, lng: 1 }, line[1]]);
    expect(r.points).toHaveLength(2);
  });
});

describe("pointAtDistance", () => {
  const r = buildRoute3D(line);
  it("nas pontas devolve o início e o fim", () => {
    expect(pointAtDistance(r, -5).lat).toBeCloseTo(line[0].lat, 6);
    expect(pointAtDistance(r, r.total + 50).lat).toBeCloseTo(line[3].lat, 6);
  });
  it("no meio fica entre os pontos vizinhos e informa o rumo", () => {
    const p = pointAtDistance(r, r.cumulative[1] / 2);
    expect(p.lat).toBeLessThan(line[0].lat);
    expect(p.lat).toBeGreaterThan(line[1].lat);
    expect(Math.round(p.bearing)).toBe(180); // indo para o sul
  });
  it("para qualquer distância o ponto está dentro da caixa do trajeto", () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 1000, noNaN: true }), (d) => {
        const p = pointAtDistance(r, d);
        expect(p.lat).toBeLessThanOrEqual(line[0].lat + 1e-9);
        expect(p.lat).toBeGreaterThanOrEqual(line[3].lat - 1e-9);
      }),
    );
  });
});

describe("bearing e câmera", () => {
  it("rumo: norte 0, leste 90", () => {
    expect(Math.round(bearingDeg({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }))).toBe(0);
    expect(Math.round(bearingDeg({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }))).toBe(90);
  });
  it("suavização gira pelo caminho curto (350° → 10°)", () => {
    const v = smoothBearing(350, 10, 0.5);
    expect(v === 0 || Math.abs(v - 360) < 1e-9 || Math.abs(v) < 1e-9).toBe(true);
  });
  it("câmera de perseguição inclina e fica perto; órbita gira", () => {
    const a = cameraFor("seguir", { lat: 1, lng: 1, bearing: 30 }, 0);
    expect(a.pitch).toBeGreaterThanOrEqual(55);
    expect(a.bearing).toBeCloseTo(30, 5);
    const o1 = cameraFor("orbita", { lat: 1, lng: 1, bearing: 30 }, 0);
    const o2 = cameraFor("orbita", { lat: 1, lng: 1, bearing: 30 }, 5000);
    expect(o1.bearing).not.toBe(o2.bearing);
  });
});

describe("duração do replay", () => {
  it("replay dura entre 20 e 90 s e escala com a velocidade", () => {
    expect(speedMultiplierSeconds(500, 1)).toBeGreaterThanOrEqual(20);
    expect(speedMultiplierSeconds(500000, 1)).toBeLessThanOrEqual(90);
    expect(speedMultiplierSeconds(10000, 2)).toBeLessThan(speedMultiplierSeconds(10000, 1));
  });
});

import { coverRect, recordingDurationMs } from "./route-3d";
describe("exportação do vídeo 3D", () => {
  it("duração fica entre 20 e 40 s", () => {
    expect(recordingDurationMs(100)).toBeGreaterThanOrEqual(20000);
    expect(recordingDurationMs(500000)).toBe(40000);
    fc.assert(fc.property(fc.double({ min: 0, max: 1e6, noNaN: true }), (m) => {
      const d = recordingDurationMs(m);
      expect(d).toBeGreaterThanOrEqual(20000);
      expect(d).toBeLessThanOrEqual(40000);
    }));
  });
  it("coverRect preenche o destino inteiro sem sobrar borda", () => {
    const r = coverRect(1000, 500, 720, 1280);
    expect(r.dh).toBeCloseTo(1280, 5);
    expect(r.dw).toBeGreaterThanOrEqual(720);
    expect(r.dx).toBeLessThanOrEqual(0);
    fc.assert(fc.property(fc.integer({ min: 50, max: 4000 }), fc.integer({ min: 50, max: 4000 }), (w, h) => {
      const c = coverRect(w, h, 720, 1280);
      expect(c.dw).toBeGreaterThanOrEqual(720 - 1e-6);
      expect(c.dh).toBeGreaterThanOrEqual(1280 - 1e-6);
    }));
  });
});
