// Intercala destaques no feed (função pura).
//
// Regra: depois de cada `every` publicações entra UM destaque. Os tipos se
// revezam — anúncio da loja, parceiro verificado, evento, anúncio, parceiro,
// evento… — e cada tipo percorre a própria lista (volta ao começo quando
// acaba). Tipo sem itens é pulado. Sem nenhum destaque, o feed fica igual.
// Nunca entra destaque depois da última publicação.

export type FeedItem<P, A, Pa, E> =
  | { kind: "post"; post: P }
  | { kind: "ad"; ad: A; key: string }
  | { kind: "partner"; partner: Pa; key: string }
  | { kind: "event"; event: E; key: string };

export const PROMO_EVERY = 3;

export type FeedPromos<A, Pa, E> = { ads?: A[]; partners?: Pa[]; events?: E[] };

export function interleaveFeed<P, A, Pa, E>(
  posts: P[],
  promos: FeedPromos<A, Pa, E>,
  every: number = PROMO_EVERY,
): FeedItem<P, A, Pa, E>[] {
  const groups = [
    { kind: "ad" as const, list: promos.ads ?? [] },
    { kind: "partner" as const, list: promos.partners ?? [] },
    { kind: "event" as const, list: promos.events ?? [] },
  ].filter((g) => g.list.length > 0);
  const step = Math.max(1, Math.floor(every));
  const used = groups.map(() => 0);
  const out: FeedItem<P, A, Pa, E>[] = [];
  let slot = 0;
  posts.forEach((post, i) => {
    out.push({ kind: "post", post });
    const isSlot = (i + 1) % step === 0 && i < posts.length - 1;
    if (!isSlot || groups.length === 0) return;
    const g = slot % groups.length;
    const group = groups[g];
    const item = group.list[used[g] % group.list.length];
    used[g]++;
    const key = `promo-${slot}`;
    if (group.kind === "ad") out.push({ kind: "ad", ad: item as A, key });
    else if (group.kind === "partner") out.push({ kind: "partner", partner: item as Pa, key });
    else out.push({ kind: "event", event: item as E, key });
    slot++;
  });
  return out;
}
