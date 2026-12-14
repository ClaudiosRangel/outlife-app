import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { parseTags, partnerProfileScore } from "./partner-profile-score";

describe("partnerProfileScore", () => {
  it("vazio = 0, completo = 100", () => {
    expect(partnerProfileScore({})).toBe(0);
    expect(
      partnerProfileScore({
        avatarUrl: "x",
        name: "Café na Trilha",
        description: "Ecoturismo no Caparaó com guias locais, café da manhã na trilha e transporte incluso.",
        category: "Agências",
        location: "Alto Caparaó, MG",
        tags: ["trilha", "café"],
        price: "R$ 150",
        phone: "32999999999",
        website: "@cafenatrilha",
        galleryCount: 3,
      }),
    ).toBe(100);
  });
  it("sempre entre 0 e 100", () => {
    fc.assert(
      fc.property(fc.string(), fc.nat(10), (s, g) => {
        const v = partnerProfileScore({ name: s, description: s, galleryCount: g });
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }),
    );
  });
});

describe("parseTags", () => {
  it("separa por vírgula, tira espaços e repetidos", () => {
    expect(parseTags("trilha, Cachoeira ,  trilha;rapel")).toEqual(["trilha", "Cachoeira", "rapel"]);
  });
});
