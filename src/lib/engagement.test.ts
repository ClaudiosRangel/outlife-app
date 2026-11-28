import { describe, it, expect } from "vitest";
import { recordBadges } from "@/lib/engagement";

describe("recordBadges", () => {
  it("primeira atividade da modalidade tem prioridade", () => {
    expect(recordBadges({ first_of_type: true, longest_distance: true }, "Trilha")).toEqual([
      "Primeira vez: Trilha no OutVitar!",
    ]);
  });
  it("lista os recordes batidos", () => {
    expect(recordBadges({ longest_distance: true, fastest: true }, "Pedalada")).toEqual(["Maior distância", "Mais rápida"]);
  });
  it("sem recorde ou sem dados, nada", () => {
    expect(recordBadges({}, "Corrida")).toEqual([]);
    expect(recordBadges(undefined, "Corrida")).toEqual([]);
  });
});
