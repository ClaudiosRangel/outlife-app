import { describe, expect, it } from "vitest";
import { HELP_ARTICLES, HELP_CATEGORIES, searchHelp } from "./help-content";

describe("Central de ajuda", () => {
  it("todo artigo tem categoria válida, passos e id único", () => {
    const cats = new Set(HELP_CATEGORIES.map((c) => c.id));
    const ids = new Set<string>();
    for (const a of HELP_ARTICLES) {
      expect(cats.has(a.category)).toBe(true);
      expect(a.steps.length).toBeGreaterThan(0);
      expect(ids.has(a.id)).toBe(false);
      ids.add(a.id);
    }
  });
  it("busca sem acento e por palavra-chave", () => {
    expect(searchHelp("notificacao")[0].id).toMatch(/notific/);
    expect(searchHelp("socorro")[0].id).toBe("sos");
    expect(searchHelp("bora")[0].id).toBe("bora-agora");
  });
  it("busca vazia não traz nada e termo inexistente também não", () => {
    expect(searchHelp("")).toEqual([]);
    expect(searchHelp("xyzxyz")).toEqual([]);
  });
});
