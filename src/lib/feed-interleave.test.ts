import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { interleaveFeed } from "./feed-interleave";

const kinds = (xs: { kind: string }[]) =>
  xs.map((x) => ({ post: "p", ad: "A", partner: "P", event: "E" })[x.kind as "post"]).join("");

describe("interleaveFeed", () => {
  it("1 destaque a cada 3 publicações, revezando anúncio, parceiro e evento", () => {
    const out = interleaveFeed(Array.from({ length: 13 }, (_, i) => i), {
      ads: ["a1", "a2"],
      partners: ["p1"],
      events: ["e1"],
    });
    expect(kinds(out)).toBe("pppApppPpppEpppAp");
  });

  it("cada tipo percorre a própria lista", () => {
    const out = interleaveFeed(Array.from({ length: 19 }, (_, i) => i), { ads: ["a1", "a2"], partners: ["p1", "p2"] });
    const promos = out.filter((x) => x.kind !== "post").map((x) => ("ad" in x ? x.ad : "partner" in x ? x.partner : ""));
    expect(promos).toEqual(["a1", "p1", "a2", "p2", "a1", "p1"]);
  });

  it("pula tipos vazios e não muda o feed sem destaques", () => {
    expect(kinds(interleaveFeed([1, 2, 3, 4, 5, 6, 7], { events: ["e"] }))).toBe("pppEpppEp");
    expect(kinds(interleaveFeed([1, 2, 3], { ads: ["a"] }))).toBe("ppp");
    expect(kinds(interleaveFeed([1, 2, 3, 4, 5], {}))).toBe("ppppp");
  });

  it("preserva todas as publicações na ordem e nunca junta dois destaques", () => {
    fc.assert(
      fc.property(fc.array(fc.integer(), { maxLength: 60 }), fc.nat(4), fc.nat(4), fc.nat(4), (posts, na, np, ne) => {
        const out = interleaveFeed(posts, {
          ads: Array(na).fill("a"),
          partners: Array(np).fill("p"),
          events: Array(ne).fill("e"),
        });
        expect(out.filter((x) => x.kind === "post").map((x) => (x as { post: number }).post)).toEqual(posts);
        for (let i = 1; i < out.length; i++) {
          expect(out[i].kind !== "post" && out[i - 1].kind !== "post").toBe(false);
        }
      }),
    );
  });
});
