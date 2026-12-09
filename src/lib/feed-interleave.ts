// Intercala anúncios de parceiros e eventos no feed (função pura).
//
// Regra: depois de cada `every` publicações entra UM destaque. Primeiro passam
// todos os anúncios de parceiros, um por vez; depois todos os eventos. Quando
// acabam, a sequência recomeça (feed longo). Sem anúncios nem eventos, o feed
// fica igual.

export type FeedItem<P, A, E> =
  | { kind: "post"; post: P }
  | { kind: "ad"; ad: A; key: string }
  | { kind: "event"; event: E; key: string };

export const PROMO_EVERY = 4;

export function interleaveFeed<P, A, E>(
  posts: P[],
  ads: A[],
  events: E[],
  every: number = PROMO_EVERY,
): FeedItem<P, A, E>[] {
  const promos: ({ kind: "ad"; ad: A } | { kind: "event"; event: E })[] = [
    ...ads.map((ad) => ({ kind: "ad" as const, ad })),
    ...events.map((event) => ({ kind: "event" as const, event })),
  ];
  const step = Math.max(1, Math.floor(every));
  const out: FeedItem<P, A, E>[] = [];
  let next = 0;
  posts.forEach((post, i) => {
    out.push({ kind: "post", post });
    // Só entre publicações: nunca depois da última.
    const isSlot = (i + 1) % step === 0 && i < posts.length - 1;
    if (isSlot && promos.length > 0) {
      const p = promos[next % promos.length];
      out.push({ ...p, key: `promo-${next}` });
      next++;
    }
  });
  return out;
}
