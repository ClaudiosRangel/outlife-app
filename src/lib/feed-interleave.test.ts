import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { interleaveFeed } from "./feed-interleave";

const kinds = (xs: { kind: string }[]) => xs.map((x) => (x.kind === "post" ? "p" : x.kind === "ad" ? "A" : "E")).join("");

describe("interleaveFeed", () => {
  it("1 destaque a cada 4 publicações: anúncios primeiro, depois eventos", () => {
    const out = interleaveFeed([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], ["a1", "a2"], ["e1"]);
    expect(kinds(out)).toBe("ppppAppppAppppEp");
    expect(out.filter((x) => x.kind === "ad").map((x) => (x as { ad: string }).ad)).toEqual(["a1", "a2"]);
  });

  it("recomeça a sequência em feed longo", () => {
    const out = interleaveFeed(Array.from({ length: 13 }, (_, i) => i), ["a1"], []);
    expect(kinds(out)).toBe("ppppAppppAppppAp");
  });

  it("nunca termina com destaque e não muda o feed sem anúncios/eventos", () => {
    expect(kinds(interleaveFeed([1, 2, 3, 4], ["a"], ["e"]))).toBe("pppp");
    expect(kinds(interleaveFeed([1, 2, 3, 4, 5], [], []))).toBe("ppppp");
  });

  it("preserva todas as publicações na ordem", () => {
    fc.assert(
      fc.property(fc.array(fc.integer(), { maxLength: 60 }), fc.nat(5), fc.nat(5), (posts, na, ne) => {
        const out = interleaveFeed(posts, Array(na).fill("a"), Array(ne).fill("e"));
        const kept = out.filter((x) => x.kind === "post").map((x) => (x as { post: number }).post);
        expect(kept).toEqual(posts);
        // Nunca dois destaques seguidos.
        for (let i = 1; i < out.length; i++) {
          expect(out[i].kind !== "post" && out[i - 1].kind !== "post").toBe(false);
        }
      }),
    );
  });
});
