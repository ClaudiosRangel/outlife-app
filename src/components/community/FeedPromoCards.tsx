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

/** Parceiros verificados para intercalar no feed (os mais bem avaliados primeiro). */
export function useFeedPartners(enabled: boolean) {
  return useQuery<Partner[]>({
    queryKey: ["feed-partners"],
    enabled,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => (await fetchPartners()).filter((p) => p.verified).slice(0, 12),
  });
}

/** Parceiro verificado no feed, no mesmo visual do Explorar. */
export function FeedPartnerCard({ partner }: { partner: Partner }) {
  return (
    <Link
      to="/parceiro/$partnerId"
      params={{ partnerId: partner.id }}
      className="block overflow-hidden rounded-3xl bg-card shadow-card active:scale-[0.99]"
    >
      <div className="relative aspect-[16/9] w-full">
        <img src={partner.img} alt={partner.name} loading="lazy" className="h-full w-full object-cover" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white backdrop-blur">
          <ShieldCheck size={10} strokeWidth={3} className="text-[var(--verified)]" /> Parceiro verificado
        </span>
        <span className="absolute bottom-3 left-3 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
          {partner.subcategory || partner.category}
        </span>
      </div>
      <div className="p-4">
        <div className="font-display text-lg font-semibold leading-tight">{partner.name}</div>
        {partner.location && (
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin size={12} /> {partner.location}
          </div>
        )}
        <div className="mt-3 flex items-center justify-between">
          <span className="flex items-center gap-1 text-xs">
            <Star size={13} className="fill-[var(--sun)] text-[var(--sun)]" />
            <span className="font-semibold">{partner.rating}</span>
            <span className="text-muted-foreground">({partner.reviews})</span>
          </span>
          <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">
            Conhecer
          </span>
        </div>
      </div>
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
