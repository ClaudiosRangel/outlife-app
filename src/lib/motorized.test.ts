import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { decideMotorized, looksMotorized } from "./motorized";

describe("looksMotorized", () => {
  it("velocidades normais de esforço físico não são suspeitas", () => {
    expect(looksMotorized({ activityType: "corrida", distanceMeters: 5000, movingSeconds: 1500 })).toBe(false); // 12 km/h
    expect(looksMotorized({ activityType: "pedalada", distanceMeters: 40000, movingSeconds: 5400 })).toBe(false); // 26,7 km/h
    expect(looksMotorized({ activityType: "caminhada", distanceMeters: 6000, movingSeconds: 3600 })).toBe(false);
  });
  it("corrida a 40 km/h e caminhada a 30 km/h são suspeitas", () => {
    expect(looksMotorized({ activityType: "corrida", distanceMeters: 10000, movingSeconds: 900 })).toBe(true);
    expect(looksMotorized({ activityType: "caminhada", distanceMeters: 5000, movingSeconds: 600 })).toBe(true);
  });
  it("trechos curtos, modalidade desconhecida ou sem tempo não são avaliados", () => {
    expect(looksMotorized({ activityType: "corrida", distanceMeters: 500, movingSeconds: 30 })).toBe(false);
    expect(looksMotorized({ activityType: "voo_livre", distanceMeters: 20000, movingSeconds: 600 })).toBe(false);
    expect(looksMotorized({ activityType: "corrida", distanceMeters: 5000, movingSeconds: 0 })).toBe(false);
  });
});

describe("decideMotorized", () => {
  it("a escolha do usuário sempre vale", () => {
    expect(decideMotorized({ userSaidMotor: true, activityType: "corrida", distanceMeters: 100, movingSeconds: 100 })).toEqual({
      motorized: true,
      source: "user",
    });
  });
  it("sem escolha, a suspeita marca como automática", () => {
    expect(decideMotorized({ userSaidMotor: false, activityType: "corrida", distanceMeters: 10000, movingSeconds: 900 })).toEqual({
      motorized: true,
      source: "auto",
    });
    expect(decideMotorized({ userSaidMotor: false, activityType: "corrida", distanceMeters: 5000, movingSeconds: 1500 })).toEqual({
      motorized: false,
      source: null,
    });
  });
  it("nunca marca motor uma corrida de ritmo humano", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1000, max: 42000 }), fc.double({ min: 3, max: 15, noNaN: true }), (dist, kmh) => {
        const secs = (dist / 1000 / kmh) * 3600;
        expect(looksMotorized({ activityType: "corrida", distanceMeters: dist, movingSeconds: secs })).toBe(false);
      }),
    );
  });
});
