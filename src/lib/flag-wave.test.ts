import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { flagWave, shadeFor } from "./flag-wave";

describe("flagWave", () => {
  it("a ponta presa ao mastro nunca se mexe", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100000, noNaN: true }), (t) => {
        expect(flagWave(0, t, 12).dy).toBeCloseTo(0, 9);
      }),
    );
  });
  it("o deslocamento nunca passa da amplitude", () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 2, noNaN: true }), fc.double({ min: 0, max: 100000, noNaN: true }), (u, t) => {
        const w = flagWave(u, t, 12);
        expect(Math.abs(w.dy)).toBeLessThanOrEqual(12 + 1e-9);
        expect(Math.abs(w.slope)).toBeLessThanOrEqual(1 + 1e-9);
      }),
    );
  });
  it("a onda anda com o tempo", () => {
    expect(flagWave(0.8, 0, 12).dy).not.toBeCloseTo(flagWave(0.8, 400, 12).dy, 3);
  });
  it("a ponta livre se mexe mais que o meio", () => {
    let maxMid = 0;
    let maxEnd = 0;
    for (let t = 0; t < 3000; t += 20) {
      maxMid = Math.max(maxMid, Math.abs(flagWave(0.3, t, 12).dy));
      maxEnd = Math.max(maxEnd, Math.abs(flagWave(1, t, 12).dy));
    }
    expect(maxEnd).toBeGreaterThan(maxMid);
  });
});

describe("shadeFor", () => {
  it("escurece na subida, clareia na descida, nunca passa de 0,24", () => {
    expect(shadeFor(1).dark).toBeCloseTo(0.24, 5);
    expect(shadeFor(-1).light).toBeGreaterThan(0);
    expect(shadeFor(0).dark).toBe(0);
    expect(shadeFor(5).dark).toBeLessThanOrEqual(0.24 + 1e-9);
  });
});
