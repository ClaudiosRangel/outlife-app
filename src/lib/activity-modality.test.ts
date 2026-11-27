// Comportamento por modalidade: ritmo/velocidade, filtro de GPS e tempo em movimento.
import { describe, it, expect } from "vitest";
import { computeActivityMetrics, paceUnitFor } from "@/lib/activity-metrics";
import { getProfile } from "@/lib/tracking-config";
import { movingMinSpeedFor, movingTimeFromPoints } from "@/lib/activity-duration";
import { computeByMetricForm } from "@/lib/metric-forms";

describe("ritmo por modalidade", () => {
  it("corrida, caminhada e trilha usam min/km", () => {
    for (const t of ["corrida", "caminhada", "trilha"]) expect(paceUnitFor(t)).toBe("km");
  });
  it("natação usa min/100 m", () => {
    expect(paceUnitFor("natacao")).toBe("100m");
    const m = computeActivityMetrics({ activityType: "natacao" as never, distanceMeters: 1000, durationSeconds: 1200 });
    expect(m.averagePaceLabel).toBe("2:00/100m");
  });
  it("bike, voo, skate, surf, remo, escalada, wakeboard usam km/h (sem pace)", () => {
    for (const t of ["pedalada", "voo_livre", "skate", "surf", "remo", "escalada", "wakeboard", "outro"]) {
      expect(paceUnitFor(t)).toBeNull();
    }
  });
  it("caminhada de 5 km em 1 h = 12:00/km e 5,0 km/h", () => {
    const m = computeActivityMetrics({ activityType: "caminhada", distanceMeters: 5000, durationSeconds: 3600 });
    expect(m.averagePaceLabel).toBe("12:00/km");
    expect(m.averageSpeedKmh).toBe("5.0");
  });
  it("trilha (pace_km) mostra ganho de elevação quando houver", () => {
    const out = computeByMetricForm("pace_km", { distanceMeters: 8000, durationSeconds: 7200, elevationGain: 640 });
    expect(out.primary?.value).toBe("15:00/km");
    expect(out.secondary?.value).toBe("640 m");
    expect(computeByMetricForm("pace_km", { distanceMeters: 8000, durationSeconds: 7200, elevationGain: 0 }).secondary).toBeNull();
  });
});

describe("filtro de GPS por modalidade", () => {
  it("cada modalidade tem perfil próprio (não cai no 'outro')", () => {
    const outro = getProfile("outro");
    for (const t of ["corrida", "natacao", "remo", "escalada", "voo_livre", "surf", "skate", "wakeboard"]) {
      expect(getProfile(t as never)).not.toBe(outro);
    }
  });
  it("tetos de velocidade fazem sentido entre modalidades", () => {
    const v = (t: string) => getProfile(t as never).maxSpeedMps;
    expect(v("caminhada")).toBeLessThan(v("corrida"));
    expect(v("corrida")).toBeLessThan(v("pedalada"));
    expect(v("natacao")).toBeLessThan(v("remo"));
    expect(v("pedalada")).toBeLessThan(v("voo_livre"));
  });
});

describe("tempo em movimento por modalidade", () => {
  // 10 pontos andando 0,1 m/s (escalada lenta) e depois parado.
  const slow = Array.from({ length: 11 }, (_, i) => ({ lat: -22 + i * 0.0000009, lng: -43, ts: i * 1000 }));
  it("escalada lenta conta como movimento", () => {
    expect(movingTimeFromPoints(slow, movingMinSpeedFor("escalada"))).toBeGreaterThanOrEqual(9);
  });
  it("o mesmo deslocamento lento em pedalada é parado", () => {
    expect(movingTimeFromPoints(slow, movingMinSpeedFor("pedalada"))).toBe(0);
  });
  it("modalidade desconhecida usa o limiar padrão", () => {
    expect(movingMinSpeedFor("xpto")).toBe(0.5);
    expect(movingMinSpeedFor(null)).toBe(0.5);
  });
});
