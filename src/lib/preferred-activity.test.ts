import { describe, it, expect } from "vitest";
import { orderActivityOptions } from "@/lib/preferred-activity";

const opts = ["outro", "surf", "pedalada", "trilha", "corrida", "remo", "caminhada"].map((code) => ({ code }));

describe("orderActivityOptions", () => {
  it("coloca a preferida primeiro e depois as destacadas na ordem fixa", () => {
    expect(orderActivityOptions(opts, "pedalada").map((o) => o.code)).toEqual([
      "pedalada", "trilha", "caminhada", "corrida", "outro", "surf", "remo",
    ]);
  });
  it("sem preferida, segue a ordem de destaque e mantém o resto na ordem recebida", () => {
    expect(orderActivityOptions(opts, null).map((o) => o.code)).toEqual([
      "trilha", "caminhada", "corrida", "pedalada", "outro", "surf", "remo",
    ]);
  });
  it("preferida desconhecida não quebra a ordem", () => {
    expect(orderActivityOptions(opts, "xpto")).toHaveLength(opts.length);
  });
});
