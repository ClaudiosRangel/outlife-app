import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Settings,
  Award,
  Mountain,
  Tent,
  Footprints,
  CheckCircle2,
  CloudSun,
  ListChecks,
  TrendingUp,
  Camera,
  Globe,
  Droplets,
  MapPin,
  Moon,
  Briefcase,
  LogOut,
  Users,
  ShieldCheck,
  MessageSquarePlus,
  Star,
  Flag,
  ChevronRight,
  ShoppingBag,
  Menu as MenuIcon,
} from "lucide-react";
import { StatusBar } from "@/components/StatusBar";
import { Stars } from "@/components/Stars";
import { Textarea } from "@/components/ui/textarea";
import avatar from "@/assets/avatar-default.svg";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";
import { openNotificationSettings } from "@/lib/open-app-settings";
import { useAuth } from "@/hooks/use-auth";
import { shouldShowForecast } from "@/lib/profile-decorative";
import { invalidatePushRegistration } from "@/lib/push-registration";
import {
  fetchMyProfile,
  resolveAsset,
  fetchUserTrails,
  fetchSavedDestinations,
  fetchFavoritePartners,
  fetchUserAchievements,
  fetchNextAdventure,
  fetchUserChecklists,
  fetchUserActivities,
  fetchMyFollowers,
  fetchMyFollowing,
  discardActivity,
  fetchUserLevelStats,
  isCurrentUserAdmin,
  countPendingApprovals,
  submitUserFeedback,
  fetchUnreadMessagesCount,
  fetchMySegments,
} from "@/lib/api";
import { classifyLevel, levelProgress, type UserLevel } from "@/lib/user-level";
import { ReferralCard } from "@/components/ReferralCard";
import type { ActivityType } from "@/lib/activity-metrics";
import { Activity as ActivityIcon, ArrowLeft as MenuBackIcon, Clock, Route as RouteIcon, UserPen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { ChecklistCreateDialog } from "@/components/ChecklistCreateDialog";
import { LocationSharingCard } from "@/components/LocationSharingCard";
import { useTranslation } from "react-i18next";
import i18n from "@/lib/i18n";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { loadActive } from "@/lib/activity-storage";
import { isOnboardingHidden, setOnboardingHidden } from "@/lib/onboarding-pref";
import { ProfileView } from "@/routes/profile-view";

export const Route = createFileRoute("/perfil")({
  component: Profile,
  head: () => ({
    meta: [
      { title: "Meu perfil — OutVitar" },
      { name: "description", content: "Seu painel pessoal: trilhas, destinos salvos, parceiros favoritos e conquistas." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/perfil" }],
  }),
});

const achievementIconMap: Record<string, typeof Mountain> = {
  summit: Mountain,
  camper: Tent,
  "100km": Footprints,
  topguide: Award,
  "500km": TrendingUp,
  photo: Camera,
  nomad: Globe,
  rain: Droplets,
  // Frente G (Req 3): conquistas por Destino via GPS.
  destinos_1: MapPin,
  destinos_5: MapPin,
  destinos_10: Award,
};



function Profile() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const [darkMode, setDarkMode] = useState(false);
  const [hasActiveTracking, setHasActiveTracking] = useState(false);
  const [logoutBlockedOpen, setLogoutBlockedOpen] = useState(false);
  // "Dê sua opinião" — Sheet de feedback do app (visível a todos).
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideHidden, setGuideHidden] = useState(() => (user ? isOnboardingHidden(user.id) : false));
  useEffect(() => {
    if (user) setGuideHidden(isOnboardingHidden(user.id));
  }, [user]);
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [feedbackRating, setFeedbackRating] = useState(0);

  // Verifica se há atividade em andamento para alterar o CTA
  useEffect(() => {
    let cancelled = false;
    loadActive().then((p) => {
      if (cancelled) return;
      setHasActiveTracking(
        p != null &&
        !("corrupted" in p) &&
        (p.status === "tracking" || p.status === "paused")
      );
    });
    return () => { cancelled = true; };
  }, []);

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user,
  });

  const { data: myTrails = [], isLoading: trailsLoading } = useQuery({
    queryKey: ["user-trails", user?.id],
    queryFn: () => fetchUserTrails(user?.id),
    enabled: !!user,
  });
  const { data: savedDestinations = [], isLoading: savedLoading } = useQuery({
    queryKey: ["saved-destinations", user?.id],
    queryFn: () => fetchSavedDestinations(user?.id),
    enabled: !!user,
  });
  const { data: favPartners = [], isLoading: favLoading } = useQuery({
    queryKey: ["fav-partners", user?.id],
    queryFn: () => fetchFavoritePartners(user?.id),
    enabled: !!user,
  });
  const { data: achievements = [] } = useQuery({
    queryKey: ["achievements", user?.id],
    queryFn: () => fetchUserAchievements(user?.id),
    enabled: !!user,
  });
  const { data: nextAdventure } = useQuery({
    queryKey: ["next-adventure", user?.id],
    queryFn: () => fetchNextAdventure(user?.id),
    enabled: !!user,
  });
  const { data: checklists = [], isLoading: checklistsLoading } = useQuery({
    queryKey: ["user-checklists"],
    queryFn: fetchUserChecklists,
    enabled: !!user,
  });
  const [checklistDialogOpen, setChecklistDialogOpen] = useState(false);
  const { data: activities = [], isLoading: activitiesLoading } = useQuery({
    queryKey: ["user-activities", user?.id],
    queryFn: fetchUserActivities,
    enabled: !!user,
  });

  // TASK 1: segmentos criados pelo usuário (para listar/criar a partir do perfil).
  const { data: mySegments = [] } = useQuery({
    queryKey: ["my-segments", user?.id],
    queryFn: fetchMySegments,
    enabled: !!user,
  });

  // Estatísticas de nível derivadas das atividades reais (item 10). O nível é
  // calculado no cliente por `classifyLevel`/`levelProgress` (funções puras).
  const { data: levelStats } = useQuery({
    queryKey: ["user-level-stats", user?.id],
    queryFn: () => fetchUserLevelStats(user?.id),
    enabled: !!user,
  });

  // Só os responsáveis (Admin_Role) veem o atalho da área administrativa.
  const { data: isAdmin = false } = useQuery({
    queryKey: ["is-current-user-admin", user?.id],
    queryFn: isCurrentUserAdmin,
    enabled: !!user,
  });

  // Mensagens não lidas — badge vermelho no card "Mensagens".
  const { data: unreadMessages = 0 } = useQuery({
    queryKey: ["unread-messages-count", user?.id],
    queryFn: fetchUnreadMessagesCount,
    enabled: !!user,
    refetchInterval: 30_000,
  });

  // Pendências de aprovação para exibir o alerta/badge no atalho admin.
  const { data: pendingApprovals = { cadastur: 0, destinations: 0, total: 0 } } = useQuery({
    queryKey: ["pending-approvals"],
    queryFn: countPendingApprovals,
    enabled: !!user && isAdmin === true,
    refetchInterval: 60_000,
  });

  const qc = useQueryClient();
  const deleteActivityMut = useMutation({
    mutationFn: (id: string) => discardActivity(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user-activities", user?.id] });
      qc.invalidateQueries({ queryKey: ["user-trails", user?.id] });
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: () => submitUserFeedback({ message: feedbackMsg, rating: feedbackRating || null }),
    onSuccess: () => {
      toast.success(t("feedback.sent"));
      setFeedbackOpen(false);
      setFeedbackMsg("");
      setFeedbackRating(0);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Bug corrigido (Requirement 12.3): os botões "Seguidores"/"Seguindo"
  // mostram `profiles.followers_count`/`following_count`, que contam
  // Post_Follow (`user_friends.status = 'following'`, ver migration
  // `20260718100000_sync-follow-counts.sql`) — não Friendship (`status =
  // 'accepted'`). Antes, ao clicar, a lista abria com `fetchFriends`
  // filtrado por `accepted`, mostrando amigos em vez de seguidores/
  // seguidos reais, o que fazia o número do card não corresponder à lista
  // exibida. `fetchMyFollowers`/`fetchMyFollowing` buscam exatamente o
  // mesmo dado usado para os contadores.
  const [openFriendList, setOpenFriendList] = useState<"followers" | "following" | null>(null);
  const { data: friendProfiles = [], isLoading: friendProfilesLoading } = useQuery({
    queryKey: ["profile-follow-list", user?.id, openFriendList],
    queryFn: () => (openFriendList === "following" ? fetchMyFollowing() : fetchMyFollowers()),
    enabled: !!user && openFriendList !== null,
  });


  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [authLoading, user, navigate]);

  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("darkMode") : null;
    const enabled = stored === "true";
    setDarkMode(enabled);
    if (enabled) document.documentElement.classList.add("dark");
  }, []);

  const toggleDark = (v: boolean) => {
    setDarkMode(v);
    if (v) document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
    localStorage.setItem("darkMode", String(v));
  };

  // Requirement 6.1/6.6: guarda de logout. Antes de executar qualquer
  // efeito de logout, re-checa o estado atual da atividade rastreada (não
  // confia apenas no snapshot lido no mount). Se houver atividade em
  // andamento (`tracking`/`paused`, incluindo Auto_Pause), abre o diálogo
  // de bloqueio e retorna SEM executar nenhum efeito de logout — a sessão
  // permanece ativa. `{corrupted:true}` é tratado como "sem atividade
  // recuperável", permitindo o logout normal (Requirement 6.5).
  const handleSignOut = async () => {
    setMenuOpen(false);
    const active = await loadActive();
    const inProgress =
      active != null &&
      !("corrupted" in active) &&
      (active.status === "tracking" || active.status === "paused");
    if (inProgress) {
      setLogoutBlockedOpen(true);
      return;
    }
    await performSignOut();
  };

  // Requirement 6: logout real, extraído de `handleSignOut`. Preserva
  // exatamente os efeitos originais.
  // Requirement 11.8: invalida o registro de push do dispositivo/
  // navegador atual antes de encerrar a sessão — nunca bloqueia o
  // logout em caso de falha (invalidatePushRegistration nunca lança).
  const performSignOut = async () => {
    await invalidatePushRegistration();
    await supabase.auth.signOut();
    toast.success(t("profile.signedOut"));
    navigate({ to: "/login" });
  };


  const displayName = profile?.full_name || user?.email?.split("@")[0] || "Aventureiro";
  const handle = profile?.username ? `@${profile.username}` : user?.email || "";
  const location = profile?.location || "";
  const rating = Number(profile?.rating ?? 4.9);
  const avatarUrl = resolveAsset(profile?.avatar_url, avatar);

  return (
    <div className="animate-float-up pb-12">
      {/* Barra superior mínima (logout/config) sobre o novo perfil unificado. */}
      <div className="flex items-center justify-between bg-gradient-forest px-5 pb-1 pt-safe text-white">
        <span className="text-xs font-medium uppercase tracking-widest text-white/70">{t("profile.title")}</span>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Abrir menu"
          className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur-md active:scale-95"
        >
          <MenuIcon size={20} />
        </button>
      </div>

      {/* Perfil unificado moderno (hero + selo ao vivo + stats + conquistas + abas). */}
      {user && <ProfileView viewedUserId={user.id} onOpenFollowList={setOpenFriendList} />}

      {/* Editar perfil: foto, nome, bio, data de nascimento etc. (como no Instagram). */}
      <div className="mx-5 mt-3">
        <Link
          to="/configuracoes"
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card py-2.5 text-sm font-semibold shadow-card active:scale-[0.99]"
        >
          <UserPen size={16} /> {t("profile.editProfile", "Editar perfil")}
        </Link>
      </div>

      {/* Atalhos do dia a dia (o resto fica no Menu). */}
      <div className="mx-5 mt-4 grid grid-cols-4 gap-2">
        {[
          { to: "/mensagens", icon: MessageSquarePlus, label: t("messages.title", "Mensagens"), badge: unreadMessages },
          { to: "/amigos", icon: Users, label: t("friends.title", "Amigos"), badge: 0 },
          { to: "/ranking", icon: TrendingUp, label: t("ranking.title", "Ranking"), badge: 0 },
          { to: "/conquistas", icon: Award, label: t("achievements.title", { defaultValue: "Conquistas" }), badge: 0 },
        ].map((a) => {
          const Icon = a.icon;
          return (
            <Link
              key={a.to}
              to={a.to}
              className="flex flex-col items-center gap-1 rounded-2xl bg-card px-1 py-3 text-center shadow-card active:scale-[0.97]"
            >
              <span className="relative grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icon size={18} />
                {a.badge > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {a.badge > 9 ? "9+" : a.badge}
                  </span>
                )}
              </span>
              <span className="w-full truncate text-[11px] font-semibold">{a.label}</span>
            </Link>
          );
        })}
      </div>

      {/* "Rastrear nova atividade" removido do perfil: já há o botão "Gravar"
          bem visível na barra inferior. Mantido AQUI apenas quando há uma
          atividade em andamento, para o usuário retomá-la rapidamente. */}
      {hasActiveTracking && (
        <div className="mx-5 mt-3">
          <Link
            to="/atividade/rastrear"
            className="flex items-center justify-between rounded-2xl bg-green-600 p-3 text-white shadow-card"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 backdrop-blur-md">
                <ActivityIcon size={16} />
              </span>
              <span className="text-sm font-semibold">{t("profile.trackActive")}</span>
            </div>
            <span className="text-xs font-medium text-white/80">{t("common.open")}</span>
          </Link>
        </div>
      )}

      {nextAdventure && shouldShowForecast(nextAdventure.forecast) && (
        <section className="px-5 mt-6">
          <h2 className="font-display text-lg font-semibold">{t("profile.nextAdventure")}</h2>
          <div className="mt-3 rounded-2xl bg-gradient-sky p-4 text-white shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs uppercase tracking-widest text-white/70">{nextAdventure.date}</div>
                <div className="font-display text-lg font-semibold">{nextAdventure.title}</div>
              </div>
              <CloudSun size={36} strokeWidth={1.5} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
              {nextAdventure.forecast.map((c) => (
                <div key={c.label} className="rounded-xl bg-white/15 py-2 backdrop-blur-md">
                  <div className="opacity-80">{c.label}</div>
                  <div className="font-semibold">{c.temp}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Menu com tudo que é configuração e "minhas coisas", agrupado. */}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" hideClose className="w-full overflow-y-auto p-0 sm:max-w-md">
          {/* Voltar como nas outras telas, abaixo da barra de status. */}
          <SheetHeader className="px-5 pb-2" style={{ paddingTop: "calc(var(--sat, 0px) + 1rem)" }}>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={t("common.back", { defaultValue: "Voltar" })}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-foreground active:scale-95"
              >
                <MenuBackIcon size={18} />
              </button>
              <SheetTitle className="font-display text-left">Menu</SheetTitle>
            </div>
          </SheetHeader>
          <Accordion type="multiple" defaultValue={["coisas"]} className="pb-4">
            <AccordionItem value="coisas" className="border-border">
              <AccordionTrigger className="px-5 text-sm font-semibold">Minhas coisas</AccordionTrigger>
              <AccordionContent className="pb-4">
      {/* Segmentos do usuário — criar e listar os meus. */}
      <section className="mx-5 mt-1 rounded-2xl bg-card p-3 shadow-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Flag size={16} />
            </span>
            <div className="flex flex-col">
              <span className="text-sm font-semibold">{t("segments.mySegments", "Meus segmentos")}</span>
              <span className="text-[11px] text-muted-foreground">
                {t("segments.mySegmentsHint", "Crie trechos e dispute o ranking")}
              </span>
            </div>
          </div>
          <Link
            to="/segmento/criar"
            className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            + {t("segments.create", "Criar segmento")}
          </Link>
        </div>

        {mySegments.length > 0 && (
          <div className="mt-3 space-y-2">
            {mySegments.map((seg) => (
              <Link
                key={seg.id}
                to="/segmento/$segmentId"
                params={{ segmentId: seg.id }}
                className="flex items-center justify-between rounded-xl bg-secondary/50 px-3 py-2 transition-base active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{seg.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {(seg.distance_meters / 1000).toFixed(2)} km
                    {seg.activity_type
                      ? ` · ${t(`activity.activityTypes.${seg.activity_type}`, { defaultValue: seg.activity_type })}`
                      : ""}
                  </div>
                </div>
                <ChevronRight size={16} className="text-muted-foreground" />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Meus pedidos (loja virtual / checkout) */}
      <div className="mx-5 mt-3">
        <Link to="/pedidos" className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <ShoppingBag size={16} />
            </span>
            <span className="text-sm font-semibold">{t("orders.title", "Meus pedidos")}</span>
          </div>
          <span className="text-xs text-primary font-medium">{t("common.open")}</span>
        </Link>
      </div>

      {/* Coleções do dono: Salvos e Favoritos (Trilhas/Atividades saíram —
          Atividades já aparece no perfil unificado acima; Trilhas era
          redundante com Atividades). */}
      <section className="px-5 mt-6">
        <Tabs defaultValue="salvos">
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="salvos">{t("profile.tabs.saved")}</TabsTrigger>
            <TabsTrigger value="favoritos">{t("profile.tabs.favorites")}</TabsTrigger>
          </TabsList>
          <TabsContent value="salvos" className="mt-3 space-y-2">
            {savedLoading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)
            ) : savedDestinations.length === 0 ? (
              <div className="rounded-2xl bg-card p-6 text-center text-xs text-muted-foreground shadow-card">
                {t("common.empty", "Nada por aqui ainda.")}
              </div>
            ) : savedDestinations.map((d) => (
              <div key={d.name} className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
                <span className="text-sm font-medium">{d.name}</span>
                <span className="text-xs text-muted-foreground">{d.region}</span>
              </div>
            ))}
          </TabsContent>
          <TabsContent value="favoritos" className="mt-3 space-y-2">
            {favLoading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)
            ) : favPartners.length === 0 ? (
              <div className="rounded-2xl bg-card p-6 text-center text-xs text-muted-foreground shadow-card">
                {t("common.empty", "Nada por aqui ainda.")}
              </div>
            ) : favPartners.map((p) => (
              <div key={p.name} className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
                <span className="text-sm font-medium">{p.name}</span>
                <span className="text-xs text-muted-foreground">{p.category}</span>
              </div>
            ))}
          </TabsContent>
        </Tabs>
      </section>


      <section className="px-5 mt-6">
        {(() => {
          // Nível geral derivado das atividades reais (item 10). Fallback para
          // stats vazias enquanto carrega → iniciante/0% (piso).
          const overall = levelStats?.overall ?? {
            completedActivities: 0,
            totalKm: 0,
            totalElevationGain: 0,
          };
          const level = classifyLevel(overall);
          const progress = levelProgress(overall);
          const hasAnyActivity = overall.completedActivities > 0;
          // Nível só das atividades REALMENTE praticadas (byType com atividade
          // concluída > 0), em vez de uma lista fixa. Sem prática → "não definido".
          const byType = levelStats?.byType ?? {};
          const practiced: Array<{ type: string; level: UserLevel }> = Object.entries(byType)
            .filter(([, s]) => (s?.completedActivities ?? 0) > 0)
            .map(([type, s]) => ({ type, level: classifyLevel(s) }));

          if (!hasAnyActivity) {
            return (
              <div className="rounded-2xl bg-card p-4 shadow-card">
                <div className="text-sm font-semibold text-muted-foreground">
                  {t("profile.levelUndefined", "Nível ainda não definido")}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("profile.levelUndefinedHint", "Você ainda não registrou nenhuma atividade. Comece a gravar para evoluir seu nível.")}
                </p>
                <Link
                  to="/ranking"
                  className="mt-3 flex items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-xs font-semibold text-foreground transition-base active:scale-[0.99]"
                >
                  <span className="flex items-center gap-2">
                    <Award size={14} className="text-primary" /> {t("ranking.title")}
                  </span>
                  <span className="text-primary">{t("common.open")}</span>
                </Link>
              </div>
            );
          }

          return (
            <div className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  {t(`profile.levels.${level}`)}
                </span>
                <span className="text-xs text-muted-foreground">{progress}%</span>
              </div>
              <Progress value={progress} className="mt-3" />
              {level !== "avancado" && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {t("profile.levelHint", { remaining: 100 - progress })}
                </p>
              )}

              {/* Nível por tipo — só das modalidades praticadas. */}
              {practiced.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {practiced.map(({ type, level: lvl }) => (
                    <span
                      key={type}
                      className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-secondary-foreground"
                    >
                      {t(`activity.activityTypes.${type}`, { defaultValue: type })}: {t(`profile.levels.${lvl}`)}
                    </span>
                  ))}
                </div>
              )}

              {/* Atalho para os rankings (item 12). */}
              <Link
                to="/ranking"
                className="mt-3 flex items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-xs font-semibold text-foreground transition-base active:scale-[0.99]"
              >
                <span className="flex items-center gap-2">
                  <Award size={14} className="text-primary" /> {t("ranking.title")}
                </span>
                <span className="text-primary">{t("common.open")}</span>
              </Link>

              {/* Atalho para as Conquistas (Bloco 2). */}
              <Link
                to="/conquistas"
                className="mt-2 flex items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-xs font-semibold text-foreground transition-base active:scale-[0.99]"
              >
                <span className="flex items-center gap-2">
                  <Award size={14} className="text-primary" /> {t("achievements.title", { defaultValue: "Conquistas" })}
                </span>
                <span className="text-primary">{t("common.open")}</span>
              </Link>
            </div>
          );
        })()}
      </section>
      <section className="px-5 mt-6">

        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{t("profile.checklist")}</h2>
          <button
            onClick={() => setChecklistDialogOpen(true)}
            className="text-xs font-semibold text-primary hover:underline"
          >
            + {t("checklist.createCta")}
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {checklistsLoading && (
            <>
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </>
          )}
          {!checklistsLoading && checklists.length === 0 && (
            <div className="rounded-2xl bg-card p-5 text-center shadow-card">
              <ListChecks className="mx-auto mb-2 text-muted-foreground" size={28} />
              <p className="text-sm text-muted-foreground">{t("checklist.emptyState")}</p>
              <button
                onClick={() => setChecklistDialogOpen(true)}
                className="mt-3 inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                + {t("checklist.createCta")}
              </button>
            </div>
          )}
          {checklists.map((cl) => {
            const totalCl = cl.items.length;
            const doneCl = cl.items.filter((i) => i.is_checked).length;
            const pct = totalCl > 0 ? Math.round((doneCl / totalCl) * 100) : 0;
            return (
              <Link
                key={cl.id}
                to="/checklist/$checklistId"
                params={{ checklistId: cl.id }}
                className="block rounded-2xl bg-card p-4 shadow-card transition-base active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold truncate">{cl.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("checklist.progress", { done: doneCl, total: totalCl })}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">{pct}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                </div>
              </Link>
            );
          })}
        </div>

        <ChecklistCreateDialog
          open={checklistDialogOpen}
          onOpenChange={setChecklistDialogOpen}
        />



      </section>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="convite" className="border-border">
              <AccordionTrigger className="px-5 text-sm font-semibold">Convidar amigos</AccordionTrigger>
              <AccordionContent className="pb-4">
      {/* Programa de indicação: convide amigos e ganhe cupom */}
      <ReferralCard inviterName={displayName} />

              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="privacidade" className="border-border">
              <AccordionTrigger className="px-5 text-sm font-semibold">Localização e privacidade</AccordionTrigger>
              <AccordionContent className="pb-4">
      {Capacitor.isNativePlatform() && (
        <div className="mx-5 mb-3">
          <button
            type="button"
            onClick={async () => {
              const ok = await openNotificationSettings();
              if (!ok) toast.info("Abra as configurações do celular → Apps → OutVitar → Notificações.");
            }}
            className="flex w-full items-center justify-between rounded-2xl bg-card p-3 text-left shadow-card"
          >
            <span>
              <span className="block text-sm font-semibold">Notificações do OutVitar</span>
              <span className="block text-xs text-muted-foreground">Ligar ou desligar nas configurações do celular</span>
            </span>
            <ChevronRight size={16} className="text-muted-foreground" />
          </button>
        </div>
      )}
      <LocationSharingCard
        currentMode={(profile?.location_sharing_mode as "none" | "friends" | "public" | undefined) ?? "none"}
        lastUpdate={(profile as { location_updated_at?: string | null } | undefined)?.location_updated_at ?? null}
      />



      <div className="mx-5 mt-3">
        <Link to="/configuracoes" onClick={() => setMenuOpen(false)} className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
          <span className="text-sm font-semibold">{t("profile.editProfileMenu", "Editar perfil e conta")}</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </Link>
      </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="aparencia" className="border-border">
              <AccordionTrigger className="px-5 text-sm font-semibold">Aparência e idioma</AccordionTrigger>
              <AccordionContent className="pb-4">
      <section className="px-5 mt-6">
        <div className="flex items-center justify-between rounded-2xl bg-card p-4 shadow-card">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-secondary-foreground">
              <Moon size={16} />
            </span>
            <div>
              <div className="text-sm font-semibold">{t("profile.darkMode")}</div>
              <div className="text-[11px] text-muted-foreground">{t("profile.appearance")}</div>
            </div>
          </div>
          <Switch checked={darkMode} onCheckedChange={toggleDark} />
        </div>
      </section>

      <section className="px-5">
        <div className="mt-6 rounded-2xl bg-card p-3 shadow-card">
          <div className="flex items-center gap-3">
            <Globe size={16} className="text-muted-foreground" />
            <span className="text-sm font-medium flex-1">{t("profile.language", "Idioma / Language")}</span>
            <div className="flex gap-1 rounded-full bg-secondary p-1">
              {[
                { code: "pt-BR", label: "PT" },
                { code: "en", label: "EN" },
              ].map((l) => (
                <button
                  key={l.code}
                  onClick={() => i18n.changeLanguage(l.code)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-base ${i18n.language === l.code ? "bg-primary text-primary-foreground" : "text-secondary-foreground"}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

      </section>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="ajuda" className="border-border">
              <AccordionTrigger className="px-5 text-sm font-semibold">Guia e ajuda</AccordionTrigger>
              <AccordionContent className="pb-4">
      <div className="mx-5 mt-1">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("outvitar:open-onboarding"))}
          className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-3 text-sm font-semibold text-foreground active:scale-[0.98] transition-transform"
        >
          Ver o guia do app
        </button>
        {user && (
          <label className="mb-2 flex w-full cursor-pointer items-center justify-between rounded-xl border border-border bg-card px-3 py-3 text-sm">
            <span className="font-medium">Mostrar o guia ao abrir o app</span>
            <Switch
              checked={!guideHidden}
              onCheckedChange={(on) => {
                setOnboardingHidden(user.id, !on);
                setGuideHidden(!on);
              }}
            />
          </label>
        )}
        <button
          onClick={() => setFeedbackOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl bg-card p-3 shadow-card"
        >
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--sun)]/15 text-[var(--sun)]">
              <MessageSquarePlus size={16} />
            </span>
            <span className="text-sm font-semibold">{t("feedback.cta")}</span>
          </div>
          <span className="text-xs text-primary font-medium">{t("common.open")}</span>
        </button>
      </div>

              </AccordionContent>
            </AccordionItem>
          </Accordion>
          {(isAdmin || profile?.role === "partner") && (
            <div className="pb-2">
      {isAdmin && (
        <div className="mx-5 mt-3">
          <Link to="/admin" className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
            <div className="flex items-center gap-3">
              <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck size={16} />
                {pendingApprovals.total > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[9px] font-bold leading-none text-white">
                    {pendingApprovals.total > 9 ? "9+" : pendingApprovals.total}
                  </span>
                )}
              </span>
              <div className="flex flex-col">
                <span className="text-sm font-semibold">{t("admin.openCta")}</span>
                {pendingApprovals.total > 0 && (
                  <span className="text-[11px] font-medium text-red-500">
                    {t("admin.pendingAlert", { count: pendingApprovals.total })}
                  </span>
                )}
              </div>
            </div>
            <span className="text-xs text-primary font-medium">{t("common.open")}</span>
          </Link>
        </div>
      )}

      {profile?.role === "partner" && (
        <div className="mx-5 mt-3">
          <Link to="/parceiro/painel" className="flex items-center justify-between rounded-2xl bg-card p-3 shadow-card">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <Briefcase size={16} />
              </span>
              <span className="text-sm font-semibold">{t("profile.partnerPanel")}</span>
            </div>
            <span className="text-xs text-primary font-medium">{t("common.open")}</span>

          </Link>
        </div>
      )}

            </div>
          )}
          <section className="px-5 pb-8">
        <button
          onClick={handleSignOut}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-3.5 text-sm font-semibold text-foreground active:scale-[0.98] transition-transform"
        >
          <LogOut size={16} /> {t("profile.signOut")}
        </button>
          </section>
        </SheetContent>
      </Sheet>


      <Sheet open={openFriendList !== null} onOpenChange={(open) => !open && setOpenFriendList(null)}>
        <SheetContent side="bottom" className="rounded-t-3xl max-h-[80vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="font-display">
              {openFriendList === "following" ? t("profile.following") : t("profile.followers")}
            </SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-2 pb-4">
            {friendProfilesLoading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)
            ) : friendProfiles.length === 0 ? (
              <div className="rounded-2xl bg-card p-6 text-center text-xs text-muted-foreground shadow-card">
                {t("common.empty", "Nada por aqui ainda.")}
              </div>
            ) : (
              friendProfiles.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
                  <img
                    src={resolveAsset(p.avatar_url, avatar)}
                    alt={p.full_name || ""}
                    className="h-10 w-10 rounded-full object-cover"
                    width={80}
                    height={80}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{p.full_name || t("profile.title")}</div>
                    {p.username && <div className="truncate text-xs text-muted-foreground">@{p.username}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Requirement 6.2/6.3/6.4: diálogo de bloqueio de logout quando há
          atividade em andamento. Segue o padrão de Sheet já usado neste
          arquivo (seguidores). As três ações refletem o design.md:
          - Finalizar: navega para /atividade/rastrear (fluxo de finalização
            já existente); após finalizar, loadActive() deixa de indicar
            atividade em andamento e o logout subsequente é permitido (6.3).
          - Descartar: limpa o active_activity local (clearActive, função real
            de activity-storage) e executa o logout real (6.4).
          - Cancelar: fecha o diálogo mantendo sessão e atividade intactas
            (6.6). */}
      <Sheet open={logoutBlockedOpen} onOpenChange={setLogoutBlockedOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-display flex items-center gap-2">
              <ActivityIcon size={18} className="text-primary" />
              {t("profile.logoutBlocked.title")}
            </SheetTitle>
          </SheetHeader>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("profile.logoutBlocked.description")}
          </p>
          <div className="mt-5 space-y-2 pb-4">
            <button
              onClick={() => {
                setLogoutBlockedOpen(false);
                navigate({ to: "/atividade/rastrear" });
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-forest py-3.5 text-sm font-semibold text-white active:scale-[0.98] transition-transform"
            >
              {t("profile.logoutBlocked.finish")}
            </button>
            <button
              onClick={() => setLogoutBlockedOpen(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-3.5 text-sm font-semibold text-foreground active:scale-[0.98] transition-transform"
            >
              {t("profile.logoutBlocked.cancel")}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Dê sua opinião */}
      <Sheet open={feedbackOpen} onOpenChange={setFeedbackOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-display">{t("feedback.title")}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm text-muted-foreground">{t("feedback.description")}</p>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t("feedback.ratingLabel")}</div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFeedbackRating(n)}
                    aria-label={`${n}`}
                  >
                    <Star
                      size={28}
                      className={n <= feedbackRating ? "fill-[var(--sun)] text-[var(--sun)]" : "text-muted-foreground"}
                    />
                  </button>
                ))}
              </div>
            </div>
            <Textarea
              value={feedbackMsg}
              onChange={(e) => setFeedbackMsg(e.target.value)}
              rows={4}
              placeholder={t("feedback.placeholder")}
            />
            <button
              onClick={() => {
                if (!feedbackMsg.trim()) {
                  toast.error(t("feedback.errorEmpty"));
                  return;
                }
                feedbackMutation.mutate();
              }}
              disabled={feedbackMutation.isPending}
              className="w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card disabled:opacity-60"
            >
              {feedbackMutation.isPending ? t("common.loading") : t("feedback.send")}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
