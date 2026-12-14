import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { npsGroup, npsScore, shouldPromptFeedback } from "./app-feedback";

const base = { alreadyPrompted: false, appOpens: 1, completedActivities: 0, recording: false, pathname: "/" };

describe("shouldPromptFeedback", () => {
  it("1º acesso sem atividade: não pergunta", () => {
    expect(shouldPromptFeedback(base)).toBe(false);
  });
  it("2º acesso: pergunta", () => {
    expect(shouldPromptFeedback({ ...base, appOpens: 2 })).toBe(true);
  });
  it("depois da 1ª atividade: pergunta, mesmo no 1º acesso", () => {
    expect(shouldPromptFeedback({ ...base, completedActivities: 1 })).toBe(true);
  });
  it("nunca pergunta de novo, nem gravando, nem em login/gravação", () => {
    expect(shouldPromptFeedback({ ...base, appOpens: 5, alreadyPrompted: true })).toBe(false);
    expect(shouldPromptFeedback({ ...base, appOpens: 5, recording: true })).toBe(false);
    expect(shouldPromptFeedback({ ...base, appOpens: 5, pathname: "/atividade/rastrear" })).toBe(false);
    expect(shouldPromptFeedback({ ...base, appOpens: 5, pathname: "/chat/abc" })).toBe(false);
  });
});

describe("NPS", () => {
  it("grupos", () => {
    expect(npsGroup(10)).toBe("promotor");
    expect(npsGroup(8)).toBe("neutro");
    expect(npsGroup(6)).toBe("detrator");
  });
  it("cálculo clássico", () => {
    expect(npsScore([10, 9, 8, 3])).toBe(25);
    expect(npsScore([])).toBeNull();
  });
  it("sempre entre -100 e 100", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 10 }), { minLength: 1 }), (xs) => {
        const s = npsScore(xs)!;
        expect(s).toBeGreaterThanOrEqual(-100);
        expect(s).toBeLessThanOrEqual(100);
      }),
    );
  });
});
