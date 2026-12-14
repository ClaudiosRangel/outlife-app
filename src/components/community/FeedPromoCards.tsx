/**
 * Destaques intercalados no feed: anúncio de parceiro e próximo evento.
 * Sempre com o selo "Patrocinado" / "Evento", para não se confundir com a
 * publicação de um amigo.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Calendar, MapPin, ShieldCheck, Star, Users } from "lucide-react";
import { CampaignCard } from "@/components/StartCampaignBanner";
import { supabase } from "@/integrations/supabase/client";
import { fetchPartners, type Partner, type PartnerCampaign } from "@/lib/api";
import { rotatePartners } from "@/lib/feed-interleave";

export type FeedEvent = {
  id: string;
  title: string;
  category: string | null;
  event_date: string;
  image_url: string | null;
  destination_name: string | null;
  participants: number;
};

/** Próximos eventos ativos para intercalar no feed. */
export function useFeedEvents(enabled: boolean) {
  return useQuery<FeedEvent[]>({
    queryKey: ["feed-events"],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events" as never)
        .select("id, title, category, event_date, image_url, destination:destinations(name)")
        .eq("status", "active")
        .gte("event_date", new Date().toISOString())
        .order("event_date", { ascending: true })
        .limit(10);
      if (error || !data) return [];
      const rows = data as unknown as {
        id: string;
        title: string;
        category: string | null;
        event_date: string;
        image_url: string | null;
        destination: { name: string | null } | null;
      }[];
      const ids = rows.map((r) => r.id);
      const counts = new Map<string, number>();
      if (ids.length > 0) {
        const { data: parts } = await supabase
          .from("event_participants" as never)
          .select("event_id")
          .in("event_id", ids)
          .eq("status", "confirmed");
        for (const p of (parts ?? []) as unknown as { event_id: string }[]) {
          counts.set(p.event_id, (counts.get(p.event_id) ?? 0) + 1);
        }
      }
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        event_date: r.event_date,
        image_url: r.image_url,
        destination_name: r.destination?.name ?? null,
        participants: counts.get(r.id) ?? 0,
      }));
    },
  });
}

/**
 * TODOS os parceiros ativos para o rodízio do feed (verificados primeiro,
 * ordem embaralhada a cada abertura para ninguém ficar sempre por último).
 */
export function useFeedPartners(enabled: boolean) {
  return useQuery<Partner[]>({
    queryKey: ["feed-partners"],
    enabled,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => rotatePartners(await fetchPartners()),
  });
}

/** Mesma descrição curta usada no feed e na prévia do painel do parceiro. */
function shortText(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/**
 * Parceiro no feed: vitrine com capa, logo, especialidades, fotos e preço.
 * Também é usado como prévia no painel do parceiro ("como você aparece").
 */
export function FeedPartnerCard({ partner, preview = false }: { partner: Partner; preview?: boolean }) {
  const cover = partner.gallery[0] ?? partner.img;
  const thumbs = partner.gallery.slice(1, 4);
  const hasPrice = partner.price && partner.price !== "Sob consulta";
  const body = (
    <>
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#f97316]">
          ⭐ Parceiro OutVitar
        </span>
        {partner.verified && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--verified)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--verified)]">
            <ShieldCheck size={11} strokeWidth={3} /> Verificado
          </span>
        )}
      </div>
      <div className="relative aspect-[16/9] w-full bg-muted">
        <img src={cover} alt={partner.name} loading="lazy" className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute inset-x-3 bottom-3 flex items-end gap-3">
          <img
            src={partner.img}
            alt=""
            loading="lazy"
            className="h-14 w-14 shrink-0 rounded-2xl border-2 border-white object-cover shadow-lg"
          />
          <div className="min-w-0 pb-0.5">
            <div className="truncate font-display text-lg font-semibold leading-tight text-white drop-shadow">
              {partner.name}
            </div>
            <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/90">
              <span>{partner.subcategory || partner.category}</span>
              {partner.location && (
                <>
                  <span>·</span>
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{partner.location}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="p-4">
        {partner.description && (
          <p className="text-sm leading-snug text-foreground/90">{shortText(partner.description)}</p>
        )}
        {partner.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {partner.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                {tag}
              </span>
            ))}
          </div>
        )}
        {thumbs.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {thumbs.map((src) => (
              <img key={src} src={src} alt="" loading="lazy" className="aspect-square w-full rounded-xl object-cover" />
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="flex items-center gap-1 text-xs">
              <Star size={13} className="fill-[var(--sun)] text-[var(--sun)]" />
              <span className="font-semibold">{partner.rating ? partner.rating.toFixed(1) : "Novo"}</span>
              {partner.reviews > 0 && <span className="text-muted-foreground">({partner.reviews} avaliações)</span>}
            </span>
            <div className="mt-0.5 text-xs font-semibold text-primary">
              {hasPrice ? `A partir de ${partner.price}` : "Preço sob consulta"}
            </div>
          </div>
          <span className="inline-flex shrink-0 rounded-full bg-[#f97316] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#f97316]/25">
            Conhecer
          </span>
        </div>
      </div>
    </>
  );
  if (preview) return <div className="overflow-hidden rounded-3xl bg-card shadow-card">{body}</div>;
  return (
    <Link
      to="/parceiro/$partnerId"
      params={{ partnerId: partner.id }}
      className="block overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-[#f97316]/20 active:scale-[0.99]"
    >
      {body}
    </Link>
  );
}

export function FeedAdCard({ campaign }: { campaign: PartnerCampaign }) {
  const navigate = useNavigate();
  return (
    <CampaignCard
      c={campaign}
      onClick={() => navigate({ to: "/oferta/$campaignId", params: { campaignId: campaign.id } })}
    />
  );
}

export function FeedEventCard({ event }: { event: FeedEvent }) {
  const date = new Date(event.event_date);
  const when = date.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
  const hour = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <Link
      to="/eventos/$eventId"
      params={{ eventId: event.id }}
      className="block overflow-hidden rounded-3xl bg-card shadow-card active:scale-[0.99]"
    >
      <div className="relative aspect-[16/9] w-full bg-gradient-to-br from-primary/25 to-primary/5">
        {event.image_url ? (
          <img src={event.image_url} alt={event.title} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center">
            <Calendar size={36} className="text-primary/40" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white backdrop-blur">
          Evento
        </span>
      </div>
      <div className="p-4">
        <div className="text-xs font-semibold capitalize text-primary">
          {when} · {hour}
        </div>
        <div className="mt-1 font-display text-lg font-semibold leading-tight">{event.title}</div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {event.destination_name && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} /> {event.destination_name}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Users size={12} /> {event.participants} confirmado{event.participants === 1 ? "" : "s"}
          </span>
        </div>
        <span className="mt-3 inline-flex rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">
          Quero participar
        </span>
      </div>
    </Link>
  );
}
