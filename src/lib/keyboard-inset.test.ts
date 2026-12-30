import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { androidFallbackKeyboard, bottomPaddingFor, keyboardHeightFrom } from "./keyboard-inset";

describe("keyboard-inset", () => {
  it("teclado aberto reduz a área visível", () => {
    expect(keyboardHeightFrom({ innerHeight: 800, vvHeight: 500, vvOffsetTop: 0 })).toBe(300);
  });
  it("diferenças pequenas (barra do navegador) não são teclado", () => {
    expect(keyboardHeightFrom({ innerHeight: 800, vvHeight: 770, vvOffsetTop: 0 })).toBe(0);
  });
  it("com a página deslocada, desconta o offset", () => {
    expect(keyboardHeightFrom({ innerHeight: 800, vvHeight: 500, vvOffsetTop: 120 })).toBe(180);
  });
  it("nunca devolve negativo nem NaN", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 3000 }), fc.double({ min: 0, max: 3000 }), fc.double({ min: 0, max: 500 }), (a, b, c) => {
        const k = keyboardHeightFrom({ innerHeight: a, vvHeight: b, vvOffsetTop: c });
        expect(k).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(k)).toBe(true);
      }),
    );
  });
  it("padding só existe com teclado", () => {
    expect(bottomPaddingFor(0)).toBe(0);
    expect(bottomPaddingFor(300)).toBe(316);
  });
  it("estimativa do Android", () => {
    expect(androidFallbackKeyboard(1000)).toBe(400);
  });
});
