// Quanto o perfil do parceiro está completo (função pura, testada).
// Perfil completo aparece mais bonito no feed da comunidade e converte mais.

export type PartnerProfileInput = {
  avatarUrl?: string | null;
  name?: string | null;
  description?: string | null;
  category?: string | null;
  location?: string | null;
  tags?: string[] | null;
  price?: string | null;
  phone?: string | null;
  website?: string | null;
  galleryCount?: number;
};

export type PartnerChecklistItem = { key: string; label: string; done: boolean; weight: number };

export function partnerChecklist(p: PartnerProfileInput): PartnerChecklistItem[] {
  const has = (s?: string | null) => !!s && s.trim().length > 0;
  return [
    { key: "avatar", label: "Logo ou foto de perfil", done: has(p.avatarUrl), weight: 15 },
    { key: "name", label: "Nome do negócio", done: has(p.name), weight: 10 },
    { key: "description", label: "Descrição com pelo menos 60 letras", done: (p.description?.trim().length ?? 0) >= 60, weight: 15 },
    { key: "category", label: "Categoria", done: has(p.category), weight: 5 },
    { key: "location", label: "Cidade onde atende", done: has(p.location), weight: 10 },
    { key: "tags", label: "Pelo menos 2 especialidades", done: (p.tags?.length ?? 0) >= 2, weight: 10 },
    { key: "price", label: "Preço \"a partir de\"", done: has(p.price) && p.price !== "Sob consulta", weight: 5 },
    { key: "phone", label: "WhatsApp para contato", done: has(p.phone), weight: 10 },
    { key: "website", label: "Instagram ou site", done: has(p.website), weight: 5 },
    { key: "gallery", label: "Pelo menos 3 fotos na galeria", done: (p.galleryCount ?? 0) >= 3, weight: 15 },
  ];
}

/** 0 a 100. */
export function partnerProfileScore(p: PartnerProfileInput): number {
  const items = partnerChecklist(p);
  const total = items.reduce((s, i) => s + i.weight, 0);
  const done = items.filter((i) => i.done).reduce((s, i) => s + i.weight, 0);
  return Math.round((done / total) * 100);
}

/** "trilha, cachoeira ,  rapel" -> ["trilha", "cachoeira", "rapel"] (sem repetidos, até 8). */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const t = raw.trim().replace(/\s+/g, " ").slice(0, 30);
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, 8);
}
