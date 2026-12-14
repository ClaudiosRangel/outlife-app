import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { interleaveFeed, rotatePartners } from "./feed-interleave";

const kinds = (xs: { kind: string }[]) =>
  xs.map((x) => ({ post: "p", ad: "A", partner: "P", event: "E" })[x.kind as "post"]).join("");

describe("interleaveFeed", () => {
  it("1 destaque a cada 3 publicações, com prioridade para parceiros", () => {
    const out = interleaveFeed(Array.from({ length: 16 }, (_, i) => i), {
      ads: ["a1"],
      partners: ["p1", "p2"],
      events: ["e1"],
    });
    expect(kinds(out)).toBe("pppPpppApppPpppEpppPp");
  });

  it("todos os parceiros entram em rodízio antes de repetir", () => {
    const out = interleaveFeed(Array.from({ length: 31 }, (_, i) => i), { partners: ["p1", "p2", "p3"] });
    const promos = out.filter((x) => x.kind === "partner").map((x) => ("partner" in x ? x.partner : ""));
    expect(promos).toEqual(["p1", "p2", "p3", "p1", "p2", "p3", "p1", "p2", "p3", "p1"]);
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

describe("rotatePartners", () => {
  it("mantém todos os parceiros, verificados primeiro", () => {
    fc.assert(
      fc.property(fc.array(fc.record({ id: fc.integer(), verified: fc.boolean() }), { maxLength: 30 }), (list) => {
        const out = rotatePartners(list);
        expect(out.map((p) => p.id).sort()).toEqual(list.map((p) => p.id).sort());
        const firstUnverified = out.findIndex((p) => !p.verified);
        if (firstUnverified >= 0) expect(out.slice(firstUnverified).every((p) => !p.verified)).toBe(true);
      }),
    );
  });
});
