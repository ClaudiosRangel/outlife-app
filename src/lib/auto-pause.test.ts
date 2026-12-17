import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  creditedInWindow,
  isStationary,
  movingCredit,
  stopRadiusFor,
  type WindowSample,
} from "./auto-pause";

const ORIGIN = { lat: -22.9, lng: -43.2 };
/** Desloca `m` metros para o norte (1° lat ≈ 111.320 m). */
const north = (m: number) => ORIGIN.lat + m / 111_320;

function series(n: number, stepM: number, jitterM = 0): WindowSample[] {
  const out: WindowSample[] = [];
  for (let i = 0; i < n; i++) {
    const j = jitterM ? (i % 2 === 0 ? jitterM : -jitterM) : 0;
    out.push({ lat: north(i * stepM + j), lng: ORIGIN.lng, ts: i * 1000, accuracy: 4, credited: i ? 1 : 0 });
  }
  return out;
}

describe("auto-pausa estilo Strava", () => {
  it("parado com tremor de GPS = parado", () => {
    expect(isStationary(series(20, 0, 2), stopRadiusFor("caminhada", [4]))).toBe(true);
  });

  it("caminhando 1,2 m/s não pausa", () => {
    expect(isStationary(series(20, 1.2), stopRadiusFor("caminhada", [4]))).toBe(false);
  });

  it("trilha subindo devagar (0,5 m/s) não pausa", () => {
    expect(isStationary(series(20, 0.5), stopRadiusFor("trilha", [4]))).toBe(false);
  });

  it("andando com sinal fraco (posição tremendo, sem deslocar) não pausa se o GPS mostra velocidade", () => {
    const win = series(20, 0, 2).map((s) => ({ ...s, speed: 1.3 }));
    expect(isStationary(win, stopRadiusFor("caminhada", [4]), "caminhada")).toBe(false);
  });

  it("parado com posição tremendo muito, mas velocidade ~0 no GPS = parado", () => {
    const win = series(20, 0, 9).map((s) => ({ ...s, speed: 0.1 }));
    expect(isStationary(win, stopRadiusFor("caminhada", [20]), "caminhada")).toBe(true);
  });

  it("sem 15 s de histórico nunca pausa", () => {
    expect(isStationary(series(10, 0), 5)).toBe(false);
  });

  it("raio cresce com GPS ruim, mas respeita o teto", () => {
    expect(stopRadiusFor("caminhada", [3])).toBe(5);
    expect(stopRadiusFor("caminhada", [7])).toBe(7);
    expect(stopRadiusFor("caminhada", [30])).toBe(8);
  });

  it("desconta o tempo creditado nos 15 s da parada", () => {
    expect(creditedInWindow(series(20, 0))).toBe(15);
  });

  it("intervalo curto conta inteiro; longo só se houve deslocamento", () => {
    const a = { lat: ORIGIN.lat, lng: ORIGIN.lng, ts: 0 };
    expect(movingCredit(a, { lat: north(1), lng: ORIGIN.lng, ts: 3000 }, "caminhada")).toBe(3);
    // 10 min parado em 2º plano: nada conta.
    expect(movingCredit(a, { lat: north(3), lng: ORIGIN.lng, ts: 600_000 }, "caminhada")).toBe(0);
    // 10 min andando sem leituras (800 m): conta.
    expect(movingCredit(a, { lat: north(800), lng: ORIGIN.lng, ts: 600_000 }, "caminhada")).toBe(600);
  });

  it("crédito nunca é negativo nem maior que o intervalo", () => {
    fc.assert(
      fc.property(fc.integer({ min: -5000, max: 900_000 }), fc.double({ min: 0, max: 2000, noNaN: true }), (dt, m) => {
        const c = movingCredit({ ...ORIGIN, ts: 0 }, { lat: north(m), lng: ORIGIN.lng, ts: dt }, "caminhada");
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(Math.max(0, dt / 1000));
      }),
    );
  });
});

import { reportsStandingStill } from "./auto-pause";
describe("reportsStandingStill (cronômetro não sobe parado)", () => {
  it("parado pelo GPS não credita; andando credita; sem velocidade não decide", () => {
    expect(reportsStandingStill(0, "caminhada")).toBe(true);
    expect(reportsStandingStill(0.05, "corrida")).toBe(true);
    expect(reportsStandingStill(1.2, "caminhada")).toBe(false);
    expect(reportsStandingStill(null, "caminhada")).toBe(false);
    expect(reportsStandingStill(undefined, "pedalada")).toBe(false);
  });
});
