import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Route as RouteIcon, Calendar, Share2, Loader2, Mountain, ImagePlus, Flag } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  fetchActivityById,
  fetchActivityTypes,
  fetchPublicProfile,
  resolveAsset,
  createSegment,
  fetchActivityGallery,
  addActivityImages,
  removeActivityImage,
  setActivityCover,
  MAX_ACTIVITY_PHOTOS,
} from "@/lib/api";
import { StatusBar } from "@/components/StatusBar";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { computeActivityMetrics, paceUnitFor } from "@/lib/activity-metrics";
import { computeByMetricForm, type MetricForm } from "@/lib/metric-forms";
import { generateActivityBanner, type ActivityBannerMetric, type ActivityBannerVariant } from "@/lib/banner-generator";
import { ShareStudioSheet } from "@/components/ShareStudio";
import { type StoryMetric } from "@/lib/story-generator";
import { generateActivityVideo, canExportVideo } from "@/lib/activity-video-export";
import { shareContent } from "@/lib/share";
import { useAuth } from "@/hooks/use-auth";
import { Film, Video, Sparkles, Clapperboard, X as XIcon } from "lucide-react";

const ActivityReplayMap = lazy(() => import("@/components/ActivityReplayMap"));
const ActivityReplayCinematic = lazy(() => import("@/components/ActivityReplayCinematic"));
const Replay3D = lazy(() => import("@/components/Route3D"));
const ActivityVideoOverlay = lazy(() => import("@/components/ActivityVideoOverlay"));

export const Route = createFileRoute("/atividade/$activityId")({
  component: ActivityDetailPage,
  head: ({ params }) => ({
    meta: [
      { title: "Atividade — OutVitar" },
      { name: "description", content: "Detalhes da atividade registrada." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: `/atividade/${params.activityId}` }],
  }),
});

function formatDuration(s: number | null) {
  if (!s) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

function formatDistance(m: number | null) {
  if (m == null) return "—";
  return m < 1000 ? `${m.toFixed(0)} m` : `${(m / 1000).toFixed(2)} km`;
}

function ActivityDetailPage() {
  const { t, i18n } = useTranslation();
  const { activityId } = Route.useParams();
  const { data: activity, isLoading } = useQuery({
    queryKey: ["activity", activityId],
    queryFn: () => fetchActivityById(activityId),
  });

  // Catálogo de tipos (Frente D) — usado para resolver icon_key/metric_form/
  // nome do tipo desta atividade ao montar o banner OUTVITAR (Frente E).
  const { data: activityTypes } = useQuery({
    queryKey: ["activity-types"],
    queryFn: fetchActivityTypes,
    staleTime: 5 * 60 * 1000,
  });

  const coords =
    activity?.route_geojson?.coordinates?.map((c) => ({ lat: c[1], lng: c[0] })) ?? [];
  const trackPhotos = (activity?.photos ?? []).filter(
    (p) => p && typeof p.url === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lng),
  );
  const [photoViewer, setPhotoViewer] = useState<string | null>(null);

  // Requirement 6.2/6.4: exibe o Activity_Map_Snapshot persistido quando
  // disponível e carregável, junto com métricas/descrição/foto; quando
  // ausente/corrompido, o restante da tela continua sendo exibido
  // normalmente, sem mensagem de erro (mapSnapshotLoadFailed controla
  // isso via onError da própria <img>).
  const [mapSnapshotLoadFailed, setMapSnapshotLoadFailed] = useState(false);

  // Requirement 4.6: Average_Speed final sempre exibido, e Average_Pace
  // final também quando o Activity_Type for Caminhada/Pedalada — ambos a
  // partir dos totais persistidos, pela mesma função usada durante o
  // rastreamento em tempo real (computeActivityMetrics).
  const finalMetrics = computeActivityMetrics({
    activityType: activity?.activity_type ?? null,
    distanceMeters: activity?.distance_meters ?? 0,
    durationSeconds: activity?.duration_seconds ?? 0,
  });

  // Requirement 1.2/1.3 (Property P1): o rótulo de Elevation_Gain é sempre
  // "—" OU "<inteiro>m". Para null, <= 0, NaN, Infinity ou não-finitos,
  // exibe "—" (nunca NaN nem "0m" derivado de ausência) — mesmo padrão de
  // fallback "—" já usado nos cards de velocidade/ritmo.
  const elev = activity?.elevation_gain;
  const elevLabel =
    typeof elev === "number" && Number.isFinite(elev) && elev > 0
      ? `${Math.round(elev)}m`
      : "—";

  const [generatingBanner, setGeneratingBanner] = useState(false);
  // Frente E (Req 8): variante do banner — "photo" quando há foto do usuário,
  // senão "map". O usuário pode alternar quando ambos existirem.
  const [bannerVariant, setBannerVariant] = useState<ActivityBannerVariant | null>(null);

  // FILA #2 — Replay/vídeo PREMIUM (estilo TrivLock):
  // (a) replay cinematográfico em tela cheia; (b) vídeo próprio com métricas
  // sobrepostas; (c) compartilhar story 9:16.
  const [cinematicOpen, setCinematicOpen] = useState(false);
  const [videoOverlayUrl, setVideoOverlayUrl] = useState<string | null>(null);
  const [generatingStory, setGeneratingStory] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [view3dOpen, setView3dOpen] = useState(false);
  const { data: ownerProfile, isFetched: ownerFetched } = useQuery({
    queryKey: ["public-profile", activity?.user_id],
    queryFn: () => fetchPublicProfile(activity!.user_id),
    enabled: !!activity?.user_id && view3dOpen,
    staleTime: 5 * 60 * 1000,
  });
  const [exportingVideo, setExportingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Ponto 2: o dono pode editar/definir a imagem da atividade (ex.: atividade
  // salva offline sem foto). Sobe a nova imagem e grava em user_activities +
  // no post da comunidade vinculado.
  const { user } = useAuth();
  const qc = useQueryClient();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const isOwner = !!user && !!activity && activity.user_id === user.id;
  // Galeria de fotos da atividade (várias, como no Instagram).
  const { data: gallery = [] } = useQuery({
    queryKey: ["activity-gallery", activityId],
    queryFn: () => fetchActivityGallery(activityId),
  });
  const refreshGallery = () => {
    qc.invalidateQueries({ queryKey: ["activity-gallery", activityId] });
    qc.invalidateQueries({ queryKey: ["activity", activityId] });
    qc.invalidateQueries({ queryKey: ["community-posts"] });
  };
  const changeImageMut = useMutation({
    mutationFn: (files: File[]) => addActivityImages(activityId, files),
    onSuccess: (g) => {
      toast.success(
        t("activity.imagesAdded", { defaultValue: "Fotos adicionadas! ({{count}}/{{max}})", count: g.length, max: MAX_ACTIVITY_PHOTOS }),
      );
      refreshGallery();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const coverMut = useMutation({
    mutationFn: (url: string) => setActivityCover(activityId, url),
    onSuccess: () => {
      toast.success(t("activity.coverSet", { defaultValue: "Essa foto agora aparece na frente na comunidade." }));
      refreshGallery();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeImageMut = useMutation({
    mutationFn: (url: string) => removeActivityImage(activityId, url),
    onSuccess: () => refreshGallery(),
    onError: (e: Error) => toast.error(e.message),
  });

  // Criar segmento a partir do trajeto desta atividade (spec segmentos).
  const navigate = useNavigate();
  const createSegmentMut = useMutation({
    mutationFn: async () => {
      const polyline = (activity?.route_geojson?.coordinates ?? []) as [number, number][];
      if (polyline.length < 2) throw new Error(t("segments.tooShort", "Trajeto muito curto para um segmento."));
      const name =
        window.prompt(t("segments.namePrompt", "Nome do segmento:"), activityName || "Meu segmento")?.trim();
      if (!name) return null;
      return createSegment({ name, activityType: activity?.activity_type ?? null, polyline });
    },
    onSuccess: (seg) => {
      if (!seg) return;
      toast.success(t("segments.created", "Segmento criado!"));
      navigate({ to: "/segmento/$segmentId", params: { segmentId: seg.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Requirement 7.1/7.2/7.4/7.5/7.7: gera o Share_Banner_Image (mapa +
  // métricas) e aciona o compartilhamento já existente; exibe indicador de
  // progresso durante a geração; em falha (incluindo timeout), exibe toast
  // de erro reexecutável, sem abrir o compartilhamento com resultado
  // incompleto.
  // Resolve o tipo desta atividade no catálogo (Frente D) para obter
  // icon_key / metric_form / nome. Fallback seguro quando não há catálogo
  // carregado ou o tipo não está cadastrado.
  const catalogType = (activityTypes ?? []).find((tp) => tp.code === activity?.activity_type);
  const metricForm: MetricForm = (catalogType?.metric_form as MetricForm) ?? "speed_elevation";
  const iconKey = catalogType?.icon_key ?? "activity";
  const activityName = catalogType?.name ?? activity?.activity_type ?? "";

  const handleShareBanner = async () => {
    if (!activity) return;
    setGeneratingBanner(true);
    try {
      // Métricas resolvidas pelo metric_form do tipo (Frente D/E): distância
      // sempre + principal (ritmo/velocidade) + secundária (elevação) quando houver.
      const mf = computeByMetricForm(metricForm, {
        distanceMeters: activity.distance_meters ?? 0,
        durationSeconds: activity.duration_seconds ?? 0,
        elevationGain: activity.elevation_gain ?? null,
      });
      const metrics: ActivityBannerMetric[] = [
        {
          label: t("activity.metrics.distance"),
          value: `${((activity.distance_meters ?? 0) / 1000).toFixed(2)} km`,
        },
        {
          label: t("activity.metrics.duration"),
          value: formatDuration(activity.duration_seconds ?? null),
        },
      ];
      if (mf.primary) metrics.push({ label: mf.primary.label, value: mf.primary.value });
      if (mf.secondary) {
        metrics.push({ label: mf.secondary.label, value: mf.secondary.value });
      }

      // Variante: preferência do usuário; senão foto (se houver) ou mapa.
      const hasPhoto = !!activity.image_url;
      const hasMap = !!activity.map_snapshot_url;
      const variant: ActivityBannerVariant =
        bannerVariant ?? (hasPhoto ? "photo" : "map");
      const backgroundUrl =
        variant === "photo" ? activity.image_url : activity.map_snapshot_url;

      const blob = await generateActivityBanner({
        variant,
        backgroundUrl: backgroundUrl ?? (hasMap ? activity.map_snapshot_url : activity.image_url),
        iconKey,
        activityName,
        description: activity.description,
        defaultDescription: t("activity.bannerDefaultDescription"),
        metrics,
        // Campos legados mantidos para retrocompat/fallback interno:
        mapSnapshotUrl: activity.map_snapshot_url,
        distanceMeters: activity.distance_meters ?? 0,
        durationSeconds: activity.duration_seconds ?? 0,
        averagePaceLabel: finalMetrics.averagePaceLabel,
        averageSpeedLabel: finalMetrics.averageSpeedKmh ? `${finalMetrics.averageSpeedKmh} km/h` : "—",
      });
      // Deep link: compartilha imagem + texto com link (estilo Strava)
      const deepLink = `${window.location.origin}/a/${activityId}`;
      await shareContent({
        file: blob,
        fileName: "outvitar-atividade.webp",
        title: t("activity.shareBannerTitle"),
        text: `${t("activity.shareBannerText")} ${deepLink}`,
      });
    } catch {
      toast.error(t("activity.shareBannerError"));
    } finally {
      setGeneratingBanner(false);
    }
  };

  // Métricas grandes para o replay/vídeo/story (distância + tempo + principal
  // do metric_form + elevação quando houver).
  const premiumMetrics = (): StoryMetric[] => {
    const mf = computeByMetricForm(metricForm, {
      distanceMeters: activity?.distance_meters ?? 0,
      durationSeconds: activity?.duration_seconds ?? 0,
      elevationGain: activity?.elevation_gain ?? null,
    });
    const list: StoryMetric[] = [
      { label: t("activity.metrics.distance"), value: `${((activity?.distance_meters ?? 0) / 1000).toFixed(2)} km` },
      { label: t("activity.metrics.duration"), value: formatDuration(activity?.duration_seconds ?? null) },
    ];
    if (mf.primary) list.push({ label: mf.primary.label, value: mf.primary.value });
    if (mf.secondary) {
      list.push({ label: mf.secondary.label, value: mf.secondary.value });
    }
    return list;
  };


  const handlePickVideo = (file: File) => {
    // Libera URL anterior, se houver.
    if (videoOverlayUrl) URL.revokeObjectURL(videoOverlayUrl);
    const url = URL.createObjectURL(file);
    setVideoOverlayUrl(url);
  };

  // Gera um VÍDEO real do replay (canvas + MediaRecorder) e compartilha.
  const handleExportVideo = async () => {
    if (!activity) return;
    setExportingVideo(true);
    setVideoProgress(0);
    try {
      const extra: { label: string; value: string }[] = [];
      if (finalMetrics.averageSpeedKmh) {
        extra.push({ label: t("activity.metrics.speed"), value: `${finalMetrics.averageSpeedKmh} km/h` });
      }
      if (elevLabel !== "—") {
        extra.push({ label: t("activity.metrics.elevation"), value: elevLabel });
      }
      const blob = await generateActivityVideo({
        path: coords,
        durationSeconds: activity.duration_seconds ?? 0,
        activityName,
        extraMetrics: extra,
        videoSeconds: 12,
        photos: trackPhotos,
        onProgress: setVideoProgress,
      });
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      const deepLink = `${window.location.origin}/a/${activityId}`;
      await shareContent({
        file: blob,
        fileName: `outvitar-percurso.${ext}`,
        title: t("activity.shareBannerTitle"),
        text: `${t("activity.shareBannerText")} ${deepLink}`,
      });
    } catch {
      toast.error(t("activity.videoExportError", { defaultValue: "Não foi possível gerar o vídeo. Tente o Story 9:16." }));
    } finally {
      setExportingVideo(false);
      setVideoProgress(0);
    }
  };

  return (
    <div className="pb-10">
      <div className="bg-gradient-forest px-5 pb-4 text-white">
        <StatusBar light />
        <div className="flex items-center justify-between pt-2">
          <Link to="/perfil" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 backdrop-blur-md">
            <ArrowLeft size={16} />
          </Link>
          <span className="text-xs font-medium uppercase tracking-widest text-white/70">
            {t("activity.detailTitle")}
          </span>
          <span className="w-9" />
        </div>
      </div>

      <div className="mx-5 mt-3">
        {isLoading ? (
          <Skeleton className="h-[320px] w-full rounded-2xl" />
        ) : coords.length >= 2 ? (
          <Suspense fallback={<Skeleton className="h-[320px] w-full rounded-2xl" />}>
            <ActivityReplayMap path={coords} height={320} />
          </Suspense>
        ) : (
          <div className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground shadow-card">
            {t("activity.noRoute")}
          </div>
        )}
      </div>

      {/* Resumo: um cartão só, com os números principais em destaque e os
          complementares abaixo (antes eram 7 cartões soltos). */}
      {!isLoading && activity && (
        <div className="mx-5 mt-4 rounded-2xl bg-card p-4 shadow-card">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Calendar size={13} />
            {activity.start_time
              ? new Date(activity.start_time).toLocaleString(i18n.language, {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "—"}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <SummaryStat value={formatDistance(activity.distance_meters ?? null)} label={t("activity.metrics.distance")} big />
            <SummaryStat
              value={formatDuration(activity.duration_seconds ?? null)}
              label={t("activity.movingTime", { defaultValue: "Em movimento" })}
              big
            />
            {paceUnitFor(activity.activity_type) ? (
              <SummaryStat value={finalMetrics.averagePaceLabel ?? "—"} label={t("activity.metrics.pace")} big />
            ) : (
              <SummaryStat
                value={finalMetrics.averageSpeedKmh ? `${finalMetrics.averageSpeedKmh} km/h` : "—"}
                label={t("activity.metrics.speed")}
                big
              />
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
            {paceUnitFor(activity.activity_type) ? (
              <SummaryStat
                value={finalMetrics.averageSpeedKmh ? `${finalMetrics.averageSpeedKmh} km/h` : "—"}
                label={t("activity.metrics.speed")}
              />
            ) : (
              <span />
            )}
            <SummaryStat
              value={activity.elapsed_seconds != null ? formatDuration(activity.elapsed_seconds) : "—"}
              label={t("activity.elapsedTime", { defaultValue: "Tempo total" })}
            />
            <SummaryStat value={elevLabel} label={t("activity.metrics.elevation")} />
          </div>
        </div>
      )}

      {/* Descrição e foto opcionais adicionadas ao finalizar o
          rastreamento (ver `atividade.rastrear.tsx`). Só exibidas quando
          presentes. */}
      {gallery.length > 0 && (
        <ActivityGallery
          urls={gallery}
          onOpen={setPhotoViewer}
          onRemove={isOwner ? (url) => removeImageMut.mutate(url) : undefined}
          onMakeCover={isOwner && gallery.length > 1 ? (url) => coverMut.mutate(url) : undefined}
        />
      )}
      {activity?.description && (
        <div className="mx-5 mt-4 rounded-2xl bg-card p-4 shadow-card">
          <p className="text-sm leading-relaxed text-foreground/90">{activity.description}</p>
        </div>
      )}

      {/* Requirement 6.2/6.4: Activity_Map_Snapshot, exibido junto com as
          demais métricas/descrição/foto quando presente e carregável;
          quando ausente ou o carregamento falhar, simplesmente não
          renderiza nada aqui, sem mensagem de erro. */}
      {activity?.map_snapshot_url && !mapSnapshotLoadFailed && coords.length < 2 && (
        <div className="mx-5 mt-4">
          <img
            src={activity.map_snapshot_url}
            alt=""
            loading="lazy"
            className="h-48 w-full rounded-2xl object-cover shadow-card"
            onError={() => setMapSnapshotLoadFailed(true)}
          />
        </div>
      )}

      {/* Fotos tiradas durante a gravação (na ordem do percurso). */}
      {trackPhotos.length > 0 && (
        <div className="mx-5 mt-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {t("activity.trackPhotosTitle", { defaultValue: "Fotos do percurso" })} ({trackPhotos.length})
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {trackPhotos.map((p) => (
              <button
                key={p.url}
                type="button"
                onClick={() => setPhotoViewer(p.url)}
                className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-secondary shadow-card active:scale-95"
              >
                <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
      {photoViewer && (
        <button
          type="button"
          aria-label={t("common.close", { defaultValue: "Fechar" })}
          onClick={() => setPhotoViewer(null)}
          className="fixed inset-0 z-[100] grid place-items-center bg-black/90 p-4"
        >
          <img src={photoViewer} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
        </button>
      )}

      {/* Requirement 7.1/7.4/7.5: ação de compartilhar o Share_Banner_Image
          da atividade, com indicador de progresso durante a geração. */}
      {/* Compartilhar (banner, vídeo, story) é só de quem publicou. */}
      {!isLoading && activity && isOwner && (
        <div className="mx-5 mt-4">
          {/* Frente E (Req 8): seletor de variante do banner (Foto/Mapa),
              exibido só quando ambos os fundos existem. */}
          {activity.image_url && activity.map_snapshot_url && (
            <div className="mb-2 flex gap-2">
              <Button
                type="button"
                variant={(bannerVariant ?? "photo") === "photo" ? "default" : "outline"}
                className="h-10 flex-1 rounded-2xl text-xs"
                onClick={() => setBannerVariant("photo")}
              >
                {t("activity.bannerVariantPhoto")}
              </Button>
              <Button
                type="button"
                variant={bannerVariant === "map" ? "default" : "outline"}
                className="h-10 flex-1 rounded-2xl text-xs"
                onClick={() => setBannerVariant("map")}
              >
                {t("activity.bannerVariantMap")}
              </Button>
            </div>
          )}
          <Button
            variant="outline"
            className="w-full h-12 rounded-2xl"
            onClick={handleShareBanner}
            disabled={generatingBanner}
          >
            {generatingBanner ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
            {generatingBanner ? t("activity.generatingBanner") : t("activity.shareBanner")}
          </Button>
        </div>
      )}

      {/* FILA #2 — Replay/vídeo PREMIUM (estilo TrivLock). Só quando há trajeto. */}
      {!isLoading && activity && coords.length >= 2 && (
        <div className="mx-5 mt-4 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {isOwner
              ? t("activity.premiumTitle", { defaultValue: "Replay & compartilhamento" })
              : t("activity.replayTitle", { defaultValue: "Replay" })}
          </div>
          <button
            onClick={() => setCinematicOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-forest py-3.5 text-sm font-semibold text-white shadow-card active:scale-[0.98]"
          >
            <Film size={18} /> {t("activity.watchCinematic", { defaultValue: "Assistir percurso (tela cheia)" })}
          </button>
          <button
            onClick={() => setView3dOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-primary/10 py-3.5 text-sm font-semibold text-primary active:scale-[0.98]"
          >
            🏔️ {t("activity.watch3d", { defaultValue: "Ver em 3D (relevo, zoom e avatar)" })}
          </button>
          {/* Export de VÍDEO real do replay (compartilhável), quando o
              dispositivo suporta MediaRecorder + canvas.captureStream. */}
          {isOwner && canExportVideo() && (
            <button
              onClick={handleExportVideo}
              disabled={exportingVideo}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#f97316] bg-[#f97316]/10 py-3.5 text-sm font-semibold text-[#c2410c] active:scale-[0.98] disabled:opacity-70"
            >
              {exportingVideo ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  {t("activity.videoExporting", { defaultValue: "Gerando vídeo…" })} {Math.round(videoProgress * 100)}%
                </>
              ) : (
                <>
                  <Clapperboard size={18} /> {t("activity.shareVideo", { defaultValue: "Gerar e compartilhar vídeo" })}
                </>
              )}
            </button>
          )}
          {isOwner && (
          <div className="flex gap-2">
            <button
              onClick={() => videoInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card py-3 text-sm font-semibold active:scale-[0.98]"
            >
              <Video size={16} /> {t("activity.videoWithMetrics", { defaultValue: "Vídeo com métricas" })}
            </button>
            <button
              onClick={() => setStudioOpen(true)}
              disabled={generatingStory}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#f97316] py-3 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-60"
            >
              {generatingStory ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {t("activity.shareStory", { defaultValue: "Story 9:16" })}
            </button>
          </div>
          )}
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handlePickVideo(f);
              e.currentTarget.value = "";
            }}
          />
        </div>
      )}

      {/* Ferramentas do dono, recolhidas para não poluir a tela. */}
      {!isLoading && isOwner && (
        <details className="mx-5 mt-6 rounded-2xl bg-card px-4 py-3 shadow-card">
          <summary className="cursor-pointer text-sm font-semibold text-foreground">
            {t("activity.moreOptions", { defaultValue: "Mais opções" })}
          </summary>
      {/* Ponto 2: o dono pode trocar/definir a imagem da atividade. */}
      {!isLoading && isOwner && (
        <div className="mx-5 mt-4">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.currentTarget.value = "";
              if (files.length === 0) return;
              const room = MAX_ACTIVITY_PHOTOS - gallery.length;
              if (files.length > room) {
                toast.info(
                  t("activity.imagesLimit", {
                    defaultValue: "Máximo de {{max}} fotos por atividade: serão adicionadas {{n}}.",
                    max: MAX_ACTIVITY_PHOTOS,
                    n: Math.max(0, room),
                  }),
                );
              }
              changeImageMut.mutate(files);
            }}
          />
          <Button
            variant="outline"
            className="h-11 w-full rounded-2xl"
            onClick={() => imageInputRef.current?.click()}
            disabled={changeImageMut.isPending || gallery.length >= MAX_ACTIVITY_PHOTOS}
          >
            {changeImageMut.isPending ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
            {changeImageMut.isPending
              ? t("activity.uploadingImages", { defaultValue: "Enviando fotos…" })
              : gallery.length > 0
                ? t("activity.addMoreImages", {
                    defaultValue: "Adicionar fotos ({{count}}/{{max}})",
                    count: gallery.length,
                    max: MAX_ACTIVITY_PHOTOS,
                  })
                : t("activity.addImages", { defaultValue: "Adicionar fotos" })}
          </Button>
          {/* Criar segmento do trajeto (spec segmentos) */}
          <Button
            variant="outline"
            className="mt-2 h-11 w-full rounded-2xl"
            onClick={() => createSegmentMut.mutate()}
            disabled={createSegmentMut.isPending}
          >
            {createSegmentMut.isPending ? <Loader2 size={16} className="animate-spin" /> : <Flag size={16} />}
            {t("segments.createFromActivity", { defaultValue: "Criar segmento deste trajeto" })}
          </Button>
          {/* Criar segmento marcando início/fim no mapa (spec segmentos) */}
          <Button
            variant="outline"
            className="mt-2 h-11 w-full rounded-2xl"
            onClick={() => navigate({ to: "/segmento/criar" })}
          >
            <Flag size={16} /> {t("segments.createOnMap", { defaultValue: "Criar segmento no mapa" })}
          </Button>
        </div>
      )}

        </details>
      )}

      {/* Overlays full-screen (lazy) */}
      {cinematicOpen && coords.length >= 2 && (
        <Suspense fallback={null}>
          <ActivityReplayCinematic
            path={coords}
            durationSeconds={activity?.duration_seconds ?? 0}
            averageSpeedLabel={finalMetrics.averageSpeedKmh ? `${finalMetrics.averageSpeedKmh} km/h` : null}
            elevationLabel={elevLabel}
            activityName={activityName}
            onClose={() => setCinematicOpen(false)}
            onShareVideo={isOwner && canExportVideo() ? handleExportVideo : undefined}
            sharingVideo={exportingVideo}
            shareProgress={videoProgress}
          />
        </Suspense>
      )}
      {view3dOpen && ownerFetched && activity && coords.length >= 2 && (
        <Suspense fallback={null}>
          <Replay3D
            path={coords}
            activityType={activity.activity_type ?? null}
            avatarUrl={ownerProfile?.avatar_url ? resolveAsset(ownerProfile.avatar_url) : null}
            totalSeconds={activity.duration_seconds ?? 0}
            elevationGain={activity.elevation_gain ?? null}
            onClose={() => setView3dOpen(false)}
          />
        </Suspense>
      )}
      {studioOpen && activity && coords.length >= 2 && (
        <ShareStudioSheet
          open={studioOpen}
          onOpenChange={setStudioOpen}
          path={coords}
          activityName={activityName}
          metrics={premiumMetrics()}
          photoUrl={activity.image_url ?? null}
          activityId={activityId}
        />
      )}
      {videoOverlayUrl && coords.length >= 2 && (
        <Suspense fallback={null}>
          <ActivityVideoOverlay
            videoUrl={videoOverlayUrl}
            path={coords}
            metrics={premiumMetrics()}
            activityName={activityName}
            onClose={() => {
              URL.revokeObjectURL(videoOverlayUrl);
              setVideoOverlayUrl(null);
            }}
          />
        </Suspense>
      )}

    </div>
  );
}

/** Número do resumo da atividade (valor em cima, rótulo embaixo). */
function SummaryStat({ value, label, big = false }: { value: string; label: string; big?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={`truncate font-display font-semibold tabular-nums text-foreground ${big ? "text-xl" : "text-sm"}`}>
        {value}
      </div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}

/** Fotos da atividade em carrossel (1/N), como no Instagram. */
function ActivityGallery({
  urls,
  onOpen,
  onRemove,
  onMakeCover,
}: {
  urls: string[];
  onOpen: (url: string) => void;
  onRemove?: (url: string) => void;
  /** Escolhe a foto que aparece na frente na comunidade. */
  onMakeCover?: (url: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    const el = ref.current;
    if (!el || el.clientWidth === 0) return;
    setIndex(Math.max(0, Math.min(urls.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };
  return (
    <div className="relative mx-5 mt-4 overflow-hidden rounded-2xl shadow-card">
      <div ref={ref} onScroll={onScroll} className="flex snap-x snap-mandatory overflow-x-auto scrollbar-hide">
        {urls.map((url) => (
          <div key={url} className="relative w-full shrink-0 snap-center">
            <button type="button" onClick={() => onOpen(url)} className="block w-full">
              <img src={url} alt="" loading="lazy" className="h-72 w-full object-cover" />
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Remover esta foto da atividade?")) onRemove(url);
                }}
                aria-label="Remover foto"
                className="absolute left-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white"
              >
                <XIcon size={16} />
              </button>
            )}
            {urls.length > 1 && urls[0] === url && (
              <span className="pointer-events-none absolute bottom-7 left-3 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
                ★ Capa na comunidade
              </span>
            )}
            {onMakeCover && urls[0] !== url && (
              <button
                type="button"
                onClick={() => onMakeCover(url)}
                className="absolute bottom-7 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur"
              >
                ☆ Colocar na frente
              </button>
            )}
          </div>
        ))}
      </div>
      {urls.length > 1 && (
        <>
          <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
            {index + 1}/{urls.length}
          </span>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {urls.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full ${i === index ? "w-4 bg-white" : "w-1.5 bg-white/60"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
