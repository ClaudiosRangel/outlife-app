import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bell, HelpCircle, MapPin, Search, Sparkles, ArrowRight, Calendar, Users, Trophy, BarChart3, Plus } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import avatarFallback from "@/assets/avatar-default.svg";
import { StatusBar } from "@/components/StatusBar";
import { fetchAppContent, fetchMyProfile, fetchUnreadNotificationCount, resolveAsset, type Destination } from "@/lib/api";
import { FriendSuggestionsCarousel } from "@/components/FriendSuggestionsCarousel";
import { CommunityFeed } from "@/routes/comunidade";
import { HomeFriendsChallenge, HomeFriendsNow, HomeStartActivityCard, HomeWeek } from "@/components/home/HomeQuickSections";
import { useAuth } from "@/hooks/use-auth";
import { BoraCallsList } from "@/components/BoraAgora";
import { playNotificationSound } from "@/lib/notification-sound";
import { supabase } from "@/integrations/supabase/client";

const CATEGORY_KEYS = ["Trilhas", "Cachoeiras", "Montanhas", "Camping", "Caiaque", "Escalada"] as const;
export type HomeCategory = (typeof CATEGORY_KEYS)[number];

// Função pura de filtro por categoria (mesmo espírito de
// `filterDestinationsByDifficulty` em explorar.tsx): como `Destination` não
// tem um campo de categoria dedicado, o critério usa palavras-chave no nome
// e no `type` já persistidos. "Caiaque" e "Escalada" não têm nenhum destino
// correspondente nos dados atuais — o chip permanece clicável e com
// destaque visual, mas resulta em lista vazia (documentado, mesmo padrão
// de "accessible"/"near" em explorar.tsx que também não filtram de fato).
const CATEGORY_MATCHERS: Record<HomeCategory, (d: Destination) => boolean> = {
  Trilhas: (d) => d.type === "Trekking" || /trilha/i.test(d.name),
  Cachoeiras: (d) => /cachoeira/i.test(d.name),
  Montanhas: (d) => d.type === "Alpinismo" || /pico|montanha/i.test(d.name),
  Camping: (d) => /camping/i.test(d.name),
  Caiaque: (d) => /caiaque/i.test(d.name),
  Escalada: (d) => /escalada/i.test(d.name),
};

export function filterDestinationsByCategory(
  destinations: Destination[],
  category: HomeCategory | null,
): Destination[] {
  if (!category) return destinations;
  return destinations.filter(CATEGORY_MATCHERS[category]);
}

// Saudação dinâmica pelo horário real (Requirement solicitado pelo
// usuário): antes era a string fixa "Bom dia, Rafael" (mock visual, nunca
// ligada ao relógio nem ao usuário autenticado). Baseada na hora local do
// navegador de quem acessa — não há integração de geolocalização/timezone
// por região do mapa neste spec, então "hora local de quem acessa" é a
// aproximação mais simples e correta sem introduzir uma dependência nova.
export function greetingKeyForHour(hour: number): "goodMorning" | "goodAfternoon" | "goodEvening" {
  if (hour >= 5 && hour < 12) return "goodMorning";
  if (hour >= 12 && hour < 18) return "goodAfternoon";
  return "goodEvening";
}

export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({
    meta: [
      { title: "OutVitar — Trilhas, guias e pousadas verificadas" },
      { name: "description", content: "Marketplace outdoor colaborativo: trilhas, guias, pousadas e empresas verificadas via Cadastur." },
      { property: "og:title", content: "OutVitar — Trilhas, guias e pousadas verificadas" },
      { property: "og:description", content: "Marketplace outdoor colaborativo: trilhas, guias, pousadas e empresas verificadas via Cadastur." },
      { property: "og:url", content: "/" },
    ],
    links: [{ rel: "canonical", href: "/" }],
  }),
});

function Home() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  // Conteúdo editável pelo admin (slogan/ecossistema da Home). Cai no texto
  // default do i18n quando a chave não existe em app_content.
  const { data: appContent = {} } = useQuery({ queryKey: ["app-content"], queryFn: fetchAppContent });
  // Requirement 9.4/9.5/9.6 — indicador visual do sino. A queryKey
  // ["notifications", "unread-count"] é reaproveitada por `/notificacoes`,
  // que a invalida ao marcar notificações como lidas (Requirement 9.8),
  // fazendo o indicador desaparecer sem esperar novo carregamento.
  // Poll a cada 30s para o sino refletir notificações novas (curtidas,
  // seguidas, solicitações de amizade) sem precisar recarregar a página
  // (Requirement solicitado pelo usuário: alerta sonoro + animação).
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: fetchUnreadNotificationCount,
    enabled: !!user,
    refetchInterval: 30_000,
  });

  // Quando a contagem de não lidas aumenta (nova notificação chegou desde a
  // última leitura), toca um bip curto e anima o sino balançando.
  const previousUnreadRef = useRef<number | null>(null);
  const [bellRinging, setBellRinging] = useState(false);
  useEffect(() => {
    const previous = previousUnreadRef.current;
    const increased = previous !== null && unreadCount > previous;
    previousUnreadRef.current = unreadCount;
    if (!increased) return;
    playNotificationSound();
    setBellRinging(true);
    const timer = setTimeout(() => setBellRinging(false), 1200);
    return () => clearTimeout(timer);
  }, [unreadCount]);
  // Mesma queryKey ["my-profile", user?.id] já usada em perfil.tsx/
  // configuracoes.tsx/compliance.tsx — cache compartilhado entre telas.
  const { data: profile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user,
  });
  const displayName = profile?.full_name?.split(" ")[0] || user?.email?.split("@")[0] || "";
  const greetingKey = greetingKeyForHour(new Date().getHours());

  // Age gate (13+) e cadastro complementar agora são tratados pelo AuthGate
  // (src/components/AuthGate.tsx), depois do aceite dos termos.

  return (
    <div className="animate-float-up">
      {/* Topo compacto (sem a foto grande): logo, busca, perfil e sino. */}
      <section className="bg-gradient-forest pb-5 text-white">
        <StatusBar light />
        <div className="flex items-center justify-between px-5 pt-1">
          <BrandLogo size={56} withWordmark={false} onImage />
          <div className="flex items-center gap-2">
            <Link to="/busca" aria-label={t("nav.search", "Buscar")} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur-md">
              <Search size={18} />
            </Link>
            <Link to="/ajuda" aria-label="Me ajude" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur-md">
              <HelpCircle size={18} />
            </Link>
            {user && (
              <Link
                to="/perfil"
                aria-label={t("nav.you", "Perfil")}
                className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-white/15 ring-2 ring-white/40 backdrop-blur-md"
              >
                <img src={resolveAsset(profile?.avatar_url, avatarFallback)} alt="" className="h-full w-full object-cover" />
              </Link>
            )}
            <Link
              to="/notificacoes"
              aria-label={
                unreadCount > 0
                  ? t("notifications.bellAriaWithCount", { count: unreadCount })
                  : t("notifications.bellAria")
              }
              className="relative grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur-md"
            >
              <Bell size={18} className={bellRinging ? "animate-bell-ring" : undefined} />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </div>
        <div className="px-5 pt-3">
          <h1 className="font-display text-2xl font-semibold leading-tight">
            {displayName ? t(`home.${greetingKey}Name`, { name: displayName }) : t(`home.${greetingKey}`)}
          </h1>
          <p className="mt-0.5 text-sm text-white/75">{appContent["home.slogan"] || t("home.slogan")}</p>
        </div>
      </section>

      {/* Início = pessoas e atividades. Destinos, eventos e parceiros ficam no
          Explorar; ofertas ficam na Loja. */}
      <BoraCallsList className="pt-4 pb-2" />
      <HomeStartActivityCard />
      <HomeFriendsNow />
      <HomeFriendsChallenge />
      <HomeWeek />
      <FriendSuggestionsCarousel />
      <CommunityFeed embedded />

      <p className="mx-5 mb-8 mt-8 text-center text-[11px] uppercase tracking-widest text-muted-foreground">
        {appContent["home.ecosystem"] || t("brand.ecosystem")}
      </p>
    </div>
  );
}

/* ====== Seção de Eventos na Home — grid de cards com imagem ====== */
export function EventosHomeSection() {
  const { data: events = [] } = useQuery({
    queryKey: ["home-events"],
    queryFn: async () => {
      const { data } = await supabase
        .from("events" as never)
        .select("id, title, category, event_date, image_url, max_participants, created_by, destination:destinations(name)")
        .eq("status", "active")
        .gte("event_date", new Date().toISOString())
        .order("event_date", { ascending: true })
        .limit(4);

      if (!data || data.length === 0) return [];

      // Buscar participantes confirmados com avatar
      const eventIds = (data as any[]).map((e: any) => e.id);
      const { data: participants } = await supabase
        .from("event_participants" as never)
        .select("event_id, profile:user_id(full_name, avatar_url)")
        .in("event_id", eventIds)
        .eq("status", "confirmed");

      const participantsByEvent = new Map<string, Array<{ full_name: string | null; avatar_url: string | null }>>();
      for (const p of (participants ?? []) as any[]) {
        const list = participantsByEvent.get(p.event_id) ?? [];
        list.push(p.profile);
        participantsByEvent.set(p.event_id, list);
      }

      return (data as any[]).map((e: any) => ({
        ...e,
        participants: participantsByEvent.get(e.id) ?? [],
      }));
    },
  });

  // A seção SEMPRE aparece: sem eventos, é o ponto de entrada para criar um.
  return (
    <section className="mt-5 px-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display text-lg font-semibold">Próximos Eventos</h2>
        <div className="flex items-center gap-2">
          <Link
            to="/eventos"
            search={{ criar: true }}
            className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
          >
            <Plus size={12} /> Criar evento
          </Link>
          <Link to="/eventos" className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary">Ver todos</Link>
        </div>
      </div>
      {events.length === 0 && (
        <Link
          to="/eventos"
          search={{ criar: true }}
          className="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-card p-4 shadow-card"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Calendar size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Nenhum evento por enquanto</div>
            <div className="text-xs text-muted-foreground">Toque aqui para criar o primeiro evento da comunidade.</div>
          </div>
          <Plus size={18} className="text-primary" />
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3">
        {events.map((event: any) => (
          <Link key={event.id} to="/eventos" className="block rounded-2xl bg-card overflow-hidden shadow-card border border-border">
            {event.image_url ? (
              <div className="relative aspect-[4/3] w-full">
                <img src={event.image_url} alt={event.title} className="h-full w-full object-cover" />
                <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-medium text-foreground shadow-sm capitalize">
                  {event.category}
                </span>
              </div>
            ) : (
              <div className="relative aspect-[4/3] w-full bg-gradient-to-br from-primary/20 to-primary/5 grid place-items-center">
                <Calendar size={28} className="text-primary/40" />
                <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-medium text-foreground shadow-sm capitalize">
                  {event.category}
                </span>
              </div>
            )}
            <div className="p-2.5">
              <h3 className="text-xs font-semibold truncate">{event.title}</h3>
              <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                <Calendar size={10} />
                <span>{new Date(event.event_date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</span>
              </div>
              {event.destination?.name && (
                <div className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <MapPin size={10} />
                  <span className="truncate">{event.destination.name}</span>
                </div>
              )}
              {/* Avatares dos confirmados */}
              {event.participants.length > 0 && (
                <div className="mt-2 flex items-center">
                  <div className="flex -space-x-1.5">
                    {event.participants.slice(0, 4).map((p: any, i: number) => (
                      <div key={i} className="h-5 w-5 rounded-full border-2 border-card bg-primary/10 grid place-items-center overflow-hidden">
                        {p.avatar_url ? (
                          <img src={p.avatar_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-[8px] font-bold text-primary">{(p.full_name ?? "?")[0]?.toUpperCase()}</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <span className="ml-1.5 text-[9px] text-muted-foreground">
                    {event.participants.length} confirmado{event.participants.length > 1 ? "s" : ""}
                  </span>
                </div>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

// Loja Virtual na Home — carrossel horizontal das campanhas de parceiros
// (mesmas exibidas na Comunidade/Iniciar). Silenciosa quando não há campanha.
