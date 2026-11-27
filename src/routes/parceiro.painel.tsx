import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import {
  ChevronLeft,
  Eye,
  MessageSquare,
  ShieldCheck,
  Users,
  CheckCircle2,
  Edit3,
  Plus,
  Trash2,
  Briefcase,
  Heart,
  Star,
  CalendarClock,
} from "lucide-react";
import avatarFallback from "@/assets/avatar-default.svg";
import i18n from "@/lib/i18n";
import { useTranslation } from "react-i18next";
import { StatusBar } from "@/components/StatusBar";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  fetchMyProfile,
  updateMyProfile,
  fetchPartnerMetrics,
  fetchPartnerChart,
  fetchPartnerTrialStatus,
  uploadPartnerGalleryImage,
  resolveAsset,
  fetchMyServices,
  createService,
  deleteService,
  fetchDestinations,
  fetchPartnerLeads,
  countMyPartnerFavorites,
  fetchReviewsByPartner,
} from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Sparkles } from "lucide-react";

/** Valor do item "Outro destino" no seletor de destino do serviço. */
const OTHER_DESTINATION = "__outro__";

export const Route = createFileRoute("/parceiro/painel")({
  component: PartnerPanel,
  head: () => ({
    meta: [
      { title: "Painel do parceiro — OutVitar" },
      { name: "description", content: "Gerencie seu perfil, galeria, serviços e métricas como parceiro OutVitar." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "/parceiro/painel" }],
  }),
});



function PartnerPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [authLoading, user, navigate]);

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user,
  });

  const { data: metrics = [], isLoading: metricsLoading } = useQuery({
    queryKey: ["partner-metrics", user?.id],
    queryFn: () => fetchPartnerMetrics(user!.id),
    enabled: !!user,
  });

  const { data: chartData = [], isLoading: chartLoading } = useQuery({
    queryKey: ["partner-chart", user?.id],
    queryFn: () => fetchPartnerChart(user!.id),
    enabled: !!user,
  });

  const { data: trial, isLoading: trialLoading } = useQuery({
    queryKey: ["partner-trial", user?.id],
    queryFn: () => fetchPartnerTrialStatus(user!.id),
    enabled: !!user,
  });

  const { data: phoneData } = useQuery({
    queryKey: ["my-contact", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("profile_contacts").select("phone").eq("id", user!.id).maybeSingle();
      return data?.phone ?? "";
    },
    enabled: !!user,
  });

  const { data: services = [], isLoading: servicesLoading } = useQuery({
    queryKey: ["my-services", user?.id],
    queryFn: fetchMyServices,
    enabled: !!user,
  });

  const { data: destinations = [] } = useQuery({
    queryKey: ["destinations-list"],
    queryFn: fetchDestinations,
    enabled: !!user,
  });

  // Interações recebidas (painel do parceiro): leads/reservas, contador de
  // favoritos e avaliações recebidas.
  const { data: leads = [], isLoading: leadsLoading } = useQuery({
    queryKey: ["partner-leads", user?.id],
    queryFn: () => fetchPartnerLeads(50),
    enabled: !!user,
    refetchInterval: 30_000,
  });
  const { data: favoritesCount = 0 } = useQuery({
    queryKey: ["partner-favorites-count", user?.id],
    queryFn: countMyPartnerFavorites,
    enabled: !!user,
  });
  const { data: receivedReviews = [], isLoading: reviewsLoading } = useQuery({
    queryKey: ["partner-received-reviews", user?.id],
    queryFn: () => fetchReviewsByPartner(user!.id),
    enabled: !!user,
  });

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("Guias");
  const [phone, setPhone] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Controle de expandir/recolher das listas longas (padrão "preview + ver
  // todos"): por padrão mostra só os primeiros PREVIEW_COUNT itens.
  const PREVIEW_COUNT = 3;
  const [leadsExpanded, setLeadsExpanded] = useState(false);
  const [reviewsExpanded, setReviewsExpanded] = useState(false);
  const visibleLeads = leadsExpanded ? leads : leads.slice(0, PREVIEW_COUNT);
  const visibleReviews = reviewsExpanded ? receivedReviews : receivedReviews.slice(0, PREVIEW_COUNT);
  // Média e distribuição das avaliações recebidas (resumo no cabeçalho).
  const reviewsAvg =
    receivedReviews.length > 0
      ? receivedReviews.reduce((s, r) => s + Number(r.rating || 0), 0) / receivedReviews.length
      : 0;

  useEffect(() => {
    if (profile) {
      setName(profile.full_name ?? "");
      setDesc(profile.description ?? "");
      setCat(profile.category ?? "Guias");
    }
  }, [profile]);

  useEffect(() => {
    if (phoneData !== undefined) setPhone(phoneData);
  }, [phoneData]);

  const gallery: string[] = Array.isArray(profile?.gallery) ? profile!.gallery : [];

  const seals = [
    ...(profile?.is_verified ? [{ icon: ShieldCheck, label: "Cadastur" }] : []),
    { icon: Users, label: "Comunidade" },
    ...(profile?.is_verified ? [{ icon: CheckCircle2, label: t("common.verified") }] : []),
  ];

  const saveMutation = useMutation({
    mutationFn: async () => {
      await updateMyProfile({ full_name: name, description: desc, category: cat });
      if (user) {
        await supabase
          .from("profile_contacts")
          .upsert({ id: user.id, phone } as never, { onConflict: "id" });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-profile", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["my-contact", user?.id] });
      setEditOpen(false);
      toast.success(t("panel.saved"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const url = await uploadPartnerGalleryImage(file);
      await updateMyProfile({ gallery: [...gallery, url] });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-profile", user?.id] });
      toast.success(t("panel.saved"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) uploadMutation.mutate(f);
    e.target.value = "";
  };

  const displayName = profile?.full_name?.split(" ")[0] ?? "Parceiro";

  // ============ Meus serviços ============
  const [serviceSheetOpen, setServiceSheetOpen] = useState(false);
  const [serviceDestinationId, setServiceDestinationId] = useState("");
  // Destino digitado livremente (quando não está na lista).
  const [serviceDestinationName, setServiceDestinationName] = useState("");
  const [serviceTitle, setServiceTitle] = useState("");
  const [serviceDescription, setServiceDescription] = useState("");
  const [servicePrice, setServicePrice] = useState("");
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [serviceToDelete, setServiceToDelete] = useState<string | null>(null);

  const resetServiceForm = () => {
    setServiceDestinationName("");
    setServiceDestinationId("");
    setServiceTitle("");
    setServiceDescription("");
    setServicePrice("");
    setServiceErrors({});
  };

  const validateServiceForm = () => {
    const errors: Record<string, string> = {};
    if (!serviceDestinationId || (serviceDestinationId === OTHER_DESTINATION && !serviceDestinationName.trim())) {
      errors.destination = serviceDestinationId === OTHER_DESTINATION
        ? t("panel.services.errorDestinationName", "Digite o nome do destino.")
        : t("panel.services.errorDestination");
    }
    if (!serviceTitle.trim()) errors.title = t("panel.services.errorTitle");
    if (!serviceDescription.trim()) errors.description = t("panel.services.errorDescription");
    const priceValue = Number(servicePrice.replace(",", "."));
    if (!servicePrice.trim() || !Number.isFinite(priceValue) || priceValue <= 0) {
      errors.price = t("panel.services.errorPrice");
    }
    setServiceErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const createServiceMutation = useMutation({
    mutationFn: async () => {
      const priceValue = Number(servicePrice.replace(",", "."));
      return createService({
        destination_id: serviceDestinationId === OTHER_DESTINATION ? null : serviceDestinationId,
        destination_name: serviceDestinationId === OTHER_DESTINATION ? serviceDestinationName.trim() : null,
        title: serviceTitle.trim(),
        description: serviceDescription.trim(),
        price: priceValue,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-services", user?.id] });
      resetServiceForm();
      setServiceSheetOpen(false);
      toast.success(t("panel.services.created"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteServiceMutation = useMutation({
    mutationFn: async (id: string) => deleteService(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-services", user?.id] });
      toast.success(t("panel.services.deleted"));
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setServiceToDelete(null),
  });

  const handleCreateService = () => {
    if (!validateServiceForm()) return;
    createServiceMutation.mutate();
  };

  return (
    <div className="animate-float-up pb-24">
      <StatusBar />

      <div className="px-5 pt-2 flex items-center justify-between">
        <Link to="/perfil" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card">
          <ChevronLeft size={18} />
        </Link>
        <span className="text-xs font-medium text-muted-foreground">{t("panel.title")}</span>
        <button onClick={() => setEditOpen(true)} className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card">
          <Edit3 size={16} />
        </button>
      </div>

      <div className="px-5 mt-4">
        {profileLoading ? (
          <>
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="mt-2 h-4 w-1/2" />
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-semibold leading-tight">{t("panel.hello", { name: displayName })}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("panel.performance")}</p>
          </>
        )}
      </div>

      <div className="mt-5 px-5 grid grid-cols-2 gap-3">
        {metricsLoading ? (
          <>
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
          </>
        ) : (
          <>
            <Card className="border-primary/20 bg-gradient-to-br from-primary/10 to-card shadow-card">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardDescription className="text-[11px] uppercase tracking-widest">
                    Visualizações do perfil
                  </CardDescription>
                  <div className="grid h-9 w-9 place-items-center rounded-full bg-primary/15 text-primary">
                    <Eye size={16} />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <CardTitle className="font-display text-3xl font-semibold tabular-nums">
                  {metrics.find((m) => m.key === "views")?.value ?? "0"}
                </CardTitle>
                <p className="mt-1 text-[11px] text-muted-foreground">Total acumulado</p>
              </CardContent>
            </Card>

            <Card className="border-[var(--verified)]/30 bg-gradient-to-br from-[var(--verified)]/10 to-card shadow-card">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardDescription className="text-[11px] uppercase tracking-widest">
                    Cliques em contato
                  </CardDescription>
                  <div className="grid h-9 w-9 place-items-center rounded-full bg-[var(--verified)]/15 text-[var(--verified)]">
                    <MessageSquare size={16} />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <CardTitle className="font-display text-3xl font-semibold tabular-nums">
                  {metrics.find((m) => m.key === "whatsapp")?.value ?? "0"}
                </CardTitle>
                <p className="mt-1 text-[11px] text-muted-foreground">Leads recebidos</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Banner do Trial baseado em performance */}
      {!trialLoading && trial && (
        <div className="mt-4 px-5">
          {trial.trialActive ? (
            <Alert className="border-primary/30 bg-primary/5">
              <Sparkles className="h-4 w-4 text-primary" />
              <AlertTitle className="font-semibold">{t("partnerTrial.activeTitle")}</AlertTitle>
              <AlertDescription className="mt-1 space-y-2">
                <p className="text-xs text-muted-foreground">
                  {t("partnerTrial.remaining", { count: trial.remainingDays })}
                </p>
                <Progress value={Math.min(trial.elapsedFraction * 100, 100)} className="h-2" />
                <p className="text-[11px] text-muted-foreground">
                  {t("partnerTrial.endsAt", {
                    date: new Date(trial.endsAt).toLocaleDateString(i18n.language),
                  })}
                </p>
              </AlertDescription>
            </Alert>
          ) : (
            <Alert className="border-[var(--sun)]/40 bg-[var(--sun)]/10">
              <Sparkles className="h-4 w-4 text-[var(--sun)]" />
              <AlertTitle className="font-semibold">{t("partnerTrial.endedTitle")}</AlertTitle>
              <AlertDescription className="text-xs text-muted-foreground">
                {t("partnerTrial.endedDesc")}
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}


      <div className="mt-5 px-5 grid grid-cols-3 gap-2">
        {seals.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="flex items-center gap-2 rounded-xl bg-[var(--verified)]/10 px-3 py-2.5">
              <Icon size={16} className="text-[var(--verified)]" />
              <span className="text-[11px] font-semibold text-[var(--verified)]">{s.label}</span>
            </div>
          );
        })}
      </div>

      {/* Favoritos (só número, sem expor quem) + resumo de interações */}
      <div className="mt-4 px-5">
        <div className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-red-500/10 text-red-500">
            <Heart size={20} fill="currentColor" />
          </span>
          <div className="flex-1">
            <div className="font-display text-2xl font-semibold tabular-nums">{favoritesCount}</div>
            <div className="text-[11px] text-muted-foreground">{t("panel.favoritesLabel")}</div>
          </div>
        </div>
      </div>

      {/* Reservas / interesses recebidos (leads) — resumo + expandir */}
      <section className="mt-6 px-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock size={18} className="text-primary" />
            <h2 className="font-display text-lg font-semibold">{t("panel.leadsTitle")}</h2>
          </div>
          {leads.length > 0 && (
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {leads.length}
            </span>
          )}
        </div>
        <div className="mt-3 space-y-2">
          {leadsLoading ? (
            <Skeleton className="h-16 w-full rounded-2xl" />
          ) : leads.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-border py-6 text-center text-xs text-muted-foreground">
              {t("panel.leadsEmpty")}
            </div>
          ) : (
            <>
              {visibleLeads.map((lead) => (
                <div key={lead.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
                  <img
                    src={resolveAsset(lead.avatarUrl, avatarFallback)}
                    alt=""
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{lead.fullName ?? "Aventureiro"}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {new Date(lead.createdAt).toLocaleDateString(i18n.language)} ·{" "}
                      {new Date(lead.createdAt).toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                </div>
              ))}
              {leads.length > PREVIEW_COUNT && (
                <button
                  onClick={() => setLeadsExpanded((v) => !v)}
                  className="w-full rounded-2xl border border-border bg-card py-2.5 text-xs font-semibold text-primary"
                >
                  {leadsExpanded
                    ? t("panel.showLess")
                    : t("panel.showAllCount", { count: leads.length })}
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* Avaliações recebidas — resumo (média + total) + expandir */}
      <section className="mt-6 px-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star size={18} className="text-[var(--sun)]" />
            <h2 className="font-display text-lg font-semibold">{t("panel.reviewsTitle")}</h2>
          </div>
          {receivedReviews.length > 0 && (
            <div className="flex items-center gap-1 rounded-full bg-[var(--sun)]/10 px-2.5 py-0.5">
              <Star size={12} className="fill-[var(--sun)] text-[var(--sun)]" />
              <span className="text-xs font-semibold tabular-nums">
                {reviewsAvg.toFixed(1)} · {receivedReviews.length}
              </span>
            </div>
          )}
        </div>
        <div className="mt-3 space-y-2">
          {reviewsLoading ? (
            <Skeleton className="h-16 w-full rounded-2xl" />
          ) : receivedReviews.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-border py-6 text-center text-xs text-muted-foreground">
              {t("panel.reviewsEmpty")}
            </div>
          ) : (
            <>
            {visibleReviews.map((r) => {
              const name = r.author?.full_name ?? "Aventureiro";
              return (
                <div key={r.id} className="rounded-2xl bg-card p-4 shadow-card">
                  <div className="flex items-center gap-3">
                    <img
                      src={resolveAsset(r.author?.avatar_url, avatarFallback)}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {new Date(r.created_at).toLocaleDateString(i18n.language)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 rounded-full bg-[var(--sun)]/10 px-2 py-0.5">
                      <Star size={10} className="fill-[var(--sun)] text-[var(--sun)]" />
                      <span className="text-[11px] font-medium">{r.rating}</span>
                    </div>
                  </div>
                  {r.comment && <p className="mt-2 text-sm leading-relaxed text-foreground/80">{r.comment}</p>}
                </div>
              );
            })}
            {receivedReviews.length > PREVIEW_COUNT && (
              <button
                onClick={() => setReviewsExpanded((v) => !v)}
                className="w-full rounded-2xl border border-border bg-card py-2.5 text-xs font-semibold text-primary"
              >
                {reviewsExpanded
                  ? t("panel.showLess")
                  : t("panel.showAllCount", { count: receivedReviews.length })}
              </button>
            )}
            </>
          )}
        </div>
      </section>

      <section className="mt-6 px-5">
        <h2 className="font-display text-lg font-semibold">{t("panel.last7days")}</h2>
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
          {chartLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <div className="flex h-32 items-end justify-between gap-2">
              {chartData.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="w-full rounded-t-lg bg-primary/60" style={{ height: `${d.v}px` }} />
                  <span className="text-[10px] text-muted-foreground">{d.day}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>



      <section className="mt-6 px-5">
        <button
          onClick={() => setEditOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card active:scale-[0.98] transition-transform"
        >
          <Edit3 size={16} /> {t("panel.edit")}
        </button>
      </section>

      <section className="mt-6 px-5">
        <h2 className="font-display text-lg font-semibold">{t("panel.gallery")}</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {gallery.map((g, i) => (
            <img key={i} src={resolveAsset(g)} alt="" className="h-24 w-full rounded-xl object-cover" />
          ))}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadMutation.isPending}
            className="grid h-24 w-full place-items-center rounded-xl border-2 border-dashed border-border text-muted-foreground disabled:opacity-50"
          >
            <Plus size={20} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </section>

      <section className="mt-6 px-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{t("panel.services.title")}</h2>
          <button
            onClick={() => {
              resetServiceForm();
              setServiceSheetOpen(true);
            }}
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card"
            aria-label={t("panel.services.add")}
          >
            <Plus size={16} />
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {servicesLoading ? (
            <>
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </>
          ) : services.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border py-8 text-center text-muted-foreground">
              <Briefcase size={20} />
              <p className="text-xs">{t("panel.services.empty")}</p>
            </div>
          ) : (
            services.map((s: any) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-card"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{s.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {s.destination?.name ?? (s as { destination_name?: string | null }).destination_name ?? t("panel.services.noDestination")}
                    {s.price != null ? ` · R$ ${Number(s.price).toFixed(2)}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => setServiceToDelete(s.id)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-destructive"
                  aria-label={t("panel.services.delete")}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <Sheet open={editOpen} onOpenChange={setEditOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-display">{t("panel.editTitle")}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="p-name">{t("panel.name")}</Label>
              <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-desc">{t("panel.description")}</Label>
              <Textarea id="p-desc" value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("panel.category")}</Label>
              <Select value={cat} onValueChange={setCat}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Guias", "Agências", "Hotéis e Pousadas", "Restaurantes", "Fotógrafos", "Equipamentos", "Experiências", "Lifestyle Outdoor"].map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-phone">{t("compliance.phone")}</Label>
              <Input id="p-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="mt-2 w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card disabled:opacity-60"
            >
              {saveMutation.isPending ? t("common.loading") : t("common.save")}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet
        open={serviceSheetOpen}
        onOpenChange={(open) => {
          setServiceSheetOpen(open);
          if (!open) resetServiceForm();
        }}
      >
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-display">{t("panel.services.newTitle")}</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="s-destination">{t("panel.services.destination")}</Label>
              <Select value={serviceDestinationId} onValueChange={setServiceDestinationId}>
                <SelectTrigger id="s-destination" className={serviceErrors.destination ? "border-destructive" : ""}>
                  <SelectValue placeholder={t("panel.services.selectDestination")} />
                </SelectTrigger>
                <SelectContent>
                  {destinations.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={OTHER_DESTINATION}>
                    {t("panel.services.otherDestination", "Outro destino (digitar)")}
                  </SelectItem>
                </SelectContent>
              </Select>
              {serviceDestinationId === OTHER_DESTINATION && (
                <Input
                  autoFocus
                  value={serviceDestinationName}
                  onChange={(e) => setServiceDestinationName(e.target.value)}
                  maxLength={120}
                  placeholder={t("panel.services.destinationNamePlaceholder", "Ex.: Travessia Petrópolis x Teresópolis")}
                  className={serviceErrors.destination ? "border-destructive" : ""}
                />
              )}
              {serviceErrors.destination && (
                <p className="text-xs text-destructive">{serviceErrors.destination}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-title">{t("panel.services.titleLabel")}</Label>
              <Input
                id="s-title"
                value={serviceTitle}
                onChange={(e) => setServiceTitle(e.target.value)}
                className={serviceErrors.title ? "border-destructive" : ""}
              />
              {serviceErrors.title && <p className="text-xs text-destructive">{serviceErrors.title}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-description">{t("panel.services.descriptionLabel")}</Label>
              <Textarea
                id="s-description"
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                rows={3}
                className={serviceErrors.description ? "border-destructive" : ""}
              />
              {serviceErrors.description && (
                <p className="text-xs text-destructive">{serviceErrors.description}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-price">{t("panel.services.priceLabel")}</Label>
              <Input
                id="s-price"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={servicePrice}
                onChange={(e) => setServicePrice(e.target.value)}
                className={serviceErrors.price ? "border-destructive" : ""}
              />
              {serviceErrors.price && <p className="text-xs text-destructive">{serviceErrors.price}</p>}
            </div>
            <button
              onClick={handleCreateService}
              disabled={createServiceMutation.isPending}
              className="mt-2 w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card disabled:opacity-60"
            >
              {createServiceMutation.isPending ? t("common.loading") : t("panel.services.create")}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!serviceToDelete} onOpenChange={(open) => !open && setServiceToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("panel.services.confirmDelete")}</AlertDialogTitle>
            <AlertDialogDescription>{t("panel.services.confirmDeleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel", "Cancelar")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => serviceToDelete && deleteServiceMutation.mutate(serviceToDelete)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("common.delete", "Excluir")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
