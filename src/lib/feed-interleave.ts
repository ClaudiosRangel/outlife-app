// Intercala destaques no feed (função pura).
//
// Regra: depois de cada `every` publicações entra UM destaque. A ordem dos
// tipos segue `PROMO_PATTERN`, que dá PRIORIDADE aos parceiros (metade dos
// destaques): parceiro, anúncio da loja, parceiro, evento, parceiro… Cada
// tipo percorre a própria lista (volta ao começo só depois de mostrar todos),
// então TODOS os parceiros aparecem em rodízio. Tipo sem itens é pulado. Sem
// nenhum destaque, o feed fica igual. Nunca entra destaque depois da última
// publicação.

export type FeedItem<P, A, Pa, E> =
  | { kind: "post"; post: P }
  | { kind: "ad"; ad: A; key: string }
  | { kind: "partner"; partner: Pa; key: string }
  | { kind: "event"; event: E; key: string };

export const PROMO_EVERY = 3;

export type PromoKind = "ad" | "partner" | "event";

/** Ordem dos destaques: parceiros em 2 de cada 4 espaços. */
export const PROMO_PATTERN: PromoKind[] = ["partner", "ad", "partner", "event"];

export type FeedPromos<A, Pa, E> = { ads?: A[]; partners?: Pa[]; events?: E[] };

export function interleaveFeed<P, A, Pa, E>(
  posts: P[],
  promos: FeedPromos<A, Pa, E>,
  every: number = PROMO_EVERY,
  pattern: PromoKind[] = PROMO_PATTERN,
): FeedItem<P, A, Pa, E>[] {
  const lists: Record<PromoKind, unknown[]> = {
    ad: promos.ads ?? [],
    partner: promos.partners ?? [],
    event: promos.events ?? [],
  };
  // Só os tipos que têm itens, na ordem do padrão.
  const order = pattern.filter((k) => lists[k].length > 0);
  const step = Math.max(1, Math.floor(every));
  const used: Record<PromoKind, number> = { ad: 0, partner: 0, event: 0 };
  const out: FeedItem<P, A, Pa, E>[] = [];
  let slot = 0;
  posts.forEach((post, i) => {
    out.push({ kind: "post", post });
    const isSlot = (i + 1) % step === 0 && i < posts.length - 1;
    if (!isSlot || order.length === 0) return;
    const kind = order[slot % order.length];
    const list = lists[kind];
    const item = list[used[kind] % list.length];
    used[kind]++;
    const key = `promo-${slot}`;
    if (kind === "ad") out.push({ kind: "ad", ad: item as A, key });
    else if (kind === "partner") out.push({ kind: "partner", partner: item as Pa, key });
    else out.push({ kind: "event", event: item as E, key });
    slot++;
  });
  return out;
}

/**
 * Embaralha a lista de parceiros para o rodízio ser justo entre eles
 * (verificados primeiro, cada grupo em ordem aleatória). `random` é injetável
 * para teste.
 */
export function rotatePartners<T extends { verified?: boolean }>(list: T[], random: () => number = Math.random): T[] {
  const shuffle = (xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return [...shuffle(list.filter((p) => p.verified)), ...shuffle(list.filter((p) => !p.verified))];
}
