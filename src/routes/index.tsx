import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bell, MapPin, Search, Sparkles, ArrowRight, Calendar, Users, Trophy, BarChart3, Plus } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import hero from "@/assets/hero-mountain.jpg";
import seloCadastur from "@/assets/selo-cadastur.jpg";
import avatarFallback from "@/assets/avatar-default.svg";
import { StatusBar } from "@/components/StatusBar";
import { Stars } from "@/components/Stars";
import { fetchAppContent, fetchDestinations, fetchMyProfile, fetchPartners, fetchUnreadNotificationCount, fetchCommunityCampaigns, resolveAsset, type Destination } from "@/lib/api";
import CampaignCarousel from "@/components/CampaignCarousel";
import { FriendSuggestionsCarousel } from "@/components/FriendSuggestionsCarousel";
import { useAuth } from "@/hooks/use-auth";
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
  const { data: destinations = [] } = useQuery({ queryKey: ["destinations"], queryFn: fetchDestinations });
  const { data: partners = [] } = useQuery({ queryKey: ["partners"], queryFn: fetchPartners });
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

  const [category, setCategory] = useState<HomeCategory | null>(null);
  const filteredDestinations = useMemo(
    () => filterDestinationsByCategory(destinations, category),
    [destinations, category],
  );
  return (
    <div className="animate-float-up">
      {/* Hero */}
      <section className="relative h-[460px] overflow-hidden">
        <img src={hero} alt="Aventureiro no topo de uma montanha ao amanhecer" className="absolute inset-0 h-full w-full object-cover" width={1024} height={1280} />
        <div className="absolute inset-0 bg-gradient-hero" />
        <StatusBar light />
        <div className="relative z-10 flex items-center justify-between px-5 pt-2">
          {/* Logo transparente, bem maior (a arte já contém o wordmark
              "OutVitar", então não repetimos o texto ao lado). */}
          <BrandLogo size={104} withWordmark={false} onImage />
          <div className="flex items-center gap-2">
            <Link to="/busca" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur-md">
              <Search size={18} />
            </Link>
            {/* Avatar do usuário logado no topo (atalho para o perfil). */}
            {user && (
              <Link
                to="/perfil"
                aria-label={t("nav.you", "Você")}
                className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-white/15 ring-2 ring-white/40 backdrop-blur-md"
              >
                <img
                  src={resolveAsset(profile?.avatar_url, avatarFallback)}
                  alt=""
                  className="h-full w-full object-cover"
                />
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
              {/* Requirement solicitado pelo usuário: o sino deve mostrar a
                  quantidade de notificações não lidas, não só um indicador
                  neutro. Acima de 9 exibe "9+" para não estourar o círculo. */}
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-7 text-white">
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium backdrop-blur-md">
            <Sparkles size={12} />{" "}
            {displayName ? t(`home.${greetingKey}Name`, { name: displayName }) : t(`home.${greetingKey}`)}
          </p>
          <h1 className="font-display text-[34px] leading-[1.05] font-semibold whitespace-pre-line">
            {t("home.heroTitle")}
          </h1>
          <p className="mt-2 max-w-[18rem] text-sm text-white/80">{t("home.heroSubtitle")}</p>

          <Link
            to="/explorar"
            className="mt-5 flex items-center gap-3 rounded-2xl bg-white p-3 pl-4 text-foreground shadow-float"
          >
            <Search size={18} className="text-muted-foreground" />
            <span className="flex-1 text-sm text-muted-foreground">{t("home.searchPlaceholder")}</span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <ArrowRight size={16} />
            </span>
          </Link>
        </div>
      </section>

      {/* Quick stats — dados reais do banco */}
      <section className="mx-5 -mt-6 grid grid-cols-3 gap-2 rounded-2xl bg-card p-3 shadow-card relative z-20">
        {[
          { v: destinations.length > 0 ? `${destinations.length}` : "—", l: t("home.stats.destinations") },
          { v: partners.length > 0 ? `${partners.length}` : "—", l: t("home.stats.partners") },
          { v: partners.length > 0 ? `${Math.round((partners.filter(p => p.verified).length / partners.length) * 100)}%` : "—", l: t("home.stats.verified") },
        ].map((s) => (
          <div key={s.l} className="text-center">
            <div className="font-display text-lg font-semibold text-primary">{s.v}</div>
            <div className="text-[11px] text-muted-foreground">{s.l}</div>
          </div>
        ))}
      </section>


      {/* Eventos — grid de cards com imagem */}
      <EventosHomeSection />

      {/* Ranking & Estatísticas — atalho de destaque (Rodada 2, opção A).
          Só para usuário logado; leva à tela de ranking (abas por tipo). */}
      {user && (
        <section className="mt-6 px-5">
          <Link
            to="/ranking"
            className="flex items-center gap-3 overflow-hidden rounded-3xl bg-gradient-forest p-4 text-white shadow-float active:scale-[0.99]"
          >
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur">
              <Trophy size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-semibold leading-tight">
                {t("home.rankingTitle", "Ranking & Estatísticas")}
              </div>
              <div className="text-xs text-white/80">
                {t("home.rankingSubtitle", "Veja sua posição por modalidade e período")}
              </div>
            </div>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15">
              <BarChart3 size={18} />
            </span>
          </Link>
        </section>
      )}

      {/* Sugestões de amizade (estilo Instagram) */}
      <FriendSuggestionsCarousel />

      {/* Loja Virtual — carrossel de ofertas/publicações dos parceiros */}
      <HomeStoreSection />

      {/* Categories */}
      <section className="mt-7 px-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{t("home.categoriesTitle")}</h2>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5 pb-1">
          {CATEGORY_KEYS.map((c) => (
            <button
              key={c}
              onClick={() => setCategory((cur) => (cur === c ? null : c))}
              className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition-base ${
                category === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* Destinos populares */}
      <section className="mt-7">
        <div className="flex items-center justify-between px-5">
          <h2 className="font-display text-xl font-semibold">{t("home.popularDestinations")}</h2>
          <Link to="/explorar" className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary">{t("common.seeAll")}</Link>
        </div>
        <div className="mt-3 flex gap-3 overflow-x-auto scrollbar-hide px-5 pb-2">
          {filteredDestinations.length === 0 ? (
            <p className="px-0 text-xs text-muted-foreground">{t("home.noDestinationsForCategory")}</p>
          ) : null}
          {filteredDestinations.map((d) => (
            <Link
              key={d.id}
              to="/destino/$destinationId"
              params={{ destinationId: d.id }}
              className="relative w-[240px] shrink-0 overflow-hidden rounded-2xl shadow-card active:scale-[0.98] transition-transform"
            >
              <img src={d.img} alt={d.name} loading="lazy" className="h-[300px] w-full object-cover" width={800} height={1024} />
              <div className="absolute inset-0 bg-gradient-hero" />
              <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-md">
                <MapPin size={10} /> {d.region}
              </div>
              <div className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] font-semibold">
                ★ {d.rating}
              </div>
              <div className="absolute inset-x-3 bottom-3 text-white">
                <div className="font-display text-base font-semibold leading-tight">{d.name}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-white/80">
                  <span>{d.difficulty}</span>·<span>{d.distance}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">{d.type}</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">{d.duration}</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">{d.elevation}m</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Parceiros em destaque — carrossel automático 2 em 2 */}
      <section className="mt-7 px-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{t("home.featuredPartners")}</h2>
          <Link to="/mercado" className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary">{t("home.market")}</Link>
        </div>
        <PartnersCarousel partners={partners} />
      </section>

      {/* Slogan oficial da marca (Req 2.1) — editável pelo admin via
          app_content ('home.slogan'/'home.ecosystem'); default no i18n. */}
      <section className="mt-8 mx-5 mb-6 rounded-3xl bg-gradient-forest p-6 text-white shadow-float">
        <p className="font-display text-2xl leading-tight uppercase tracking-wide whitespace-pre-line">
          {appContent["home.slogan"] || t("home.slogan")}
        </p>
        <p className="mt-3 text-xs uppercase tracking-widest text-white/70">
          {appContent["home.ecosystem"] || t("brand.ecosystem")}
        </p>
      </section>
    </div>
  );
}

/* ====== Carrossel de parceiros — roda 2 em 2, auto a cada 4s ====== */
function PartnersCarousel({ partners }: { partners: Array<{ id: string; name: string; img: string; category: string; rating: number; reviews: number; verified: boolean }> }) {
  const [page, setPage] = useState(0);
  const totalPages = Math.ceil(partners.length / 2);

  useEffect(() => {
    if (totalPages <= 1) return;
    const interval = setInterval(() => {
      setPage((p) => (p + 1) % totalPages);
    }, 4000);
    return () => clearInterval(interval);
  }, [totalPages]);

  const visiblePartners = partners.slice(page * 2, page * 2 + 2);

  if (partners.length === 0) return null;

  return (
    <div className="mt-3">
      <div className="space-y-3 transition-opacity duration-300">
        {visiblePartners.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
            <img src={p.img} alt={p.name} loading="lazy" className="h-16 w-16 rounded-xl object-cover" width={800} height={800} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold">{p.name}</span>
                {p.verified && (
                  <img src={seloCadastur} alt="Cadastur" className="h-4 w-4 rounded-sm object-contain" />
                )}
              </div>
              <div className="text-xs text-muted-foreground">{p.category}</div>
              <div className="mt-1 flex items-center gap-1.5">
                <Stars value={p.rating} />
                <span className="text-[11px] text-muted-foreground">{p.rating} · {p.reviews}</span>
              </div>
            </div>
            <Link to="/parceiro/$partnerId" params={{ partnerId: p.id }} className="rounded-full border border-border px-3 py-1.5 text-xs font-medium">Ver</Link>
          </div>
        ))}
      </div>
      {/* Pontinhos indicadores */}
      {totalPages > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {Array.from({ length: totalPages }).map((_, i) => (
            <button
              key={i}
              onClick={() => setPage(i)}
              className={`h-1.5 rounded-full transition-all ${i === page ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/30"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ====== Seção de Eventos na Home — grid de cards com imagem ====== */
function EventosHomeSection() {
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
function HomeStoreSection() {
  const { t } = useTranslation();

  const { data: campaigns = [] } = useQuery({
    queryKey: ["community-campaigns"],
    queryFn: fetchCommunityCampaigns,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  if (campaigns.length === 0) return null;

  return (
    <section className="mt-7">
      <div className="flex items-center justify-between px-5">
        <h2 className="font-display text-xl font-semibold">{t("home.storeTitle", "Loja Virtual")}</h2>
      </div>
      <div className="mt-3 px-5">
        <CampaignCarousel campaigns={campaigns} cardWidthClass="w-[88%]" />
      </div>
    </section>
  );
}
