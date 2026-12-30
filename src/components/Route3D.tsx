// Mapa 3D do trajeto (Mapbox GL): relevo real, prédios em 3D, céu, trajeto
// desenhado sobre o terreno e um avatar que percorre o caminho.
//  - Replay3D: replay da atividade pronta (seguir / órbita / livre, velocidade,
//    barra de progresso, altitude).
//  - Live3DMap: visão 3D opcional durante a gravação (experimental).
// Se o aparelho não tiver WebGL ou o 3D falhar, avisa e o app segue no mapa 2D.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { Camera, Loader2, Pause, Play, RotateCcw, X } from "lucide-react";
import { getMapboxToken } from "@/lib/map-config";
import {
  buildRoute3D,
  cameraFor,
  lookAheadBearing,
  pointAtDistance,
  smoothBearing,
  speedMultiplierSeconds,
  type CameraMode,
  type LatLng,
  type Route3D,
} from "@/lib/route-3d";
import { fetchStreetPhoto, getMapillaryToken, type StreetPhoto } from "@/lib/mapillary";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { canExportVideo, pickVideoMimeType } from "@/lib/activity-video-export";
import { createCommunityPost, uploadCommunityPostVideo, type CommunityPostCategory } from "@/lib/api";
import { shareContent } from "@/lib/share";
import { coverRect, recordingDurationMs } from "@/lib/route-3d";
import { Capacitor } from "@capacitor/core";
import { postToInstagram, useInstagramAppId } from "@/lib/instagram-share";

// ---- Vídeo 3D (gravado a partir do mapa, para compartilhar/publicar) ----
const VW = 720;
const VH = 1280;

function loadAvatarImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
    setTimeout(() => resolve(null), 4000);
  });
}

type VideoStats = { distKm: number; seconds: number; altitude: number | null; progress: number };

/** Desenha um quadro do vídeo: mapa 3D (recortado em 9:16), avatar, marca e números. */
function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  map: mapboxgl.Map,
  pos: { lat: number; lng: number } | null,
  avatarImg: HTMLImageElement | null,
  emoji: string,
  stats: VideoStats,
  fmt: (s: number) => string,
) {
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, VW, VH);
  const mc = map.getCanvas();
  const r = coverRect(mc.width, mc.height, VW, VH);
  try {
    ctx.drawImage(mc, r.dx, r.dy, r.dw, r.dh);
  } catch {
    /* quadro ainda não pronto */
  }

  // Sombras para o texto aparecer sobre qualquer terreno.
  const top = ctx.createLinearGradient(0, 0, 0, 380);
  top.addColorStop(0, "rgba(0,0,0,0.55)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, VW, 380);
  const bottom = ctx.createLinearGradient(0, VH - 520, 0, VH);
  bottom.addColorStop(0, "rgba(0,0,0,0)");
  bottom.addColorStop(1, "rgba(0,0,0,0.7)");
  ctx.fillStyle = bottom;
  ctx.fillRect(0, VH - 520, VW, 520);

  // Avatar (o marcador do mapa é HTML e não entra no canvas: desenha aqui).
  if (pos) {
    const k = mc.width / Math.max(1, mc.clientWidth);
    const pt = map.project([pos.lng, pos.lat]);
    const x = r.dx + pt.x * k * r.scale;
    const y = r.dy + pt.y * k * r.scale;
    const R = 34;
    const cy = y - 58;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.moveTo(x - 12, cy + R - 4);
    ctx.lineTo(x + 12, cy + R - 4);
    ctx.lineTo(x, y - 8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, cy, R + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - R, cy - R, R * 2, R * 2);
    if (avatarImg) {
      ctx.drawImage(avatarImg, x - R, cy - R, R * 2, R * 2);
    } else {
      ctx.font = "34px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#000";
      ctx.fillText(emoji, x, cy + 2);
    }
    ctx.restore();
  }

  // Marca (abaixo da faixa do Instagram/WhatsApp).
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 10;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 42px sans-serif";
  ctx.fillText("OUTVITAR", 48, 230);
  ctx.font = "600 22px sans-serif";
  ctx.fillStyle = "rgba(248,250,252,0.85)";
  ctx.fillText("O QUE VOCÊ VIVEU NINGUÉM ROUBA", 48, 264);

  // Números (acima da faixa de resposta do story).
  const cols: [string, string][] = [
    ["DISTÂNCIA", `${stats.distKm.toFixed(2)} km`],
    ["TEMPO", fmt(stats.seconds)],
    ["ALTITUDE", stats.altitude != null ? `${stats.altitude} m` : "—"],
  ];
  const colW = (VW - 96) / 3;
  cols.forEach(([label, value], i) => {
    const cx = 48 + colW * i + colW / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = "#f97316";
    ctx.font = "700 20px sans-serif";
    ctx.fillText(label, cx, 1000);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 46px sans-serif";
    ctx.fillText(value, cx, 1056);
  });
  ctx.restore();

  // Barra de progresso.
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(48, 1096, VW - 96, 8);
  ctx.fillStyle = "#f97316";
  ctx.fillRect(48, 1096, (VW - 96) * Math.min(1, Math.max(0, stats.progress)), 8);

  // Créditos do mapa.
  ctx.font = "500 16px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText("© Mapbox © OpenStreetMap", 48, 1128);
}

type Style3D = "satelite" | "outdoors";
const STYLE_URL: Record<Style3D, string> = {
  satelite: "mapbox://styles/mapbox/satellite-streets-v12",
  outdoors: "mapbox://styles/mapbox/outdoors-v12",
};

const ACTIVITY_EMOJI: Record<string, string> = {
  corrida: "🏃",
  caminhada: "🚶",
  trilha: "🥾",
  pedalada: "🚴",
  natacao: "🏊",
  escalada: "🧗",
};

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

type LngLat = [number, number];
const toCoords = (pts: LatLng[]): LngLat[] => pts.map((p) => [p.lng, p.lat]);
const lineFeature = (coords: LngLat[]): GeoJSON.Feature<GeoJSON.LineString> => ({
  type: "Feature",
  properties: {},
  geometry: { type: "LineString", coordinates: coords.length >= 2 ? coords : [...coords, ...coords] },
});

/** Reduz o número de pontos (para redesenhar rápido). */
function thin(coords: LngLat[], max = 1500): LngLat[] {
  if (coords.length <= max) return coords;
  const step = coords.length / max;
  const out: LngLat[] = [];
  for (let i = 0; i < max - 1; i++) out.push(coords[Math.floor(i * step)]);
  out.push(coords[coords.length - 1]);
  return out;
}

/** Relevo, céu, prédios 3D e as duas linhas do trajeto (completo e percorrido). */
function addScene(map: mapboxgl.Map, full: LngLat[], done: LngLat[]) {
  if (!map.getSource("mapbox-dem")) {
    map.addSource("mapbox-dem", {
      type: "raster-dem",
      url: "mapbox://mapbox.mapbox-terrain-dem-v1",
      tileSize: 512,
      maxzoom: 14,
    });
  }
  map.setTerrain({ source: "mapbox-dem", exaggeration: 1.35 });
  if (!map.getLayer("sky")) {
    map.addLayer({
      id: "sky",
      type: "sky",
      paint: {
        "sky-type": "atmosphere",
        "sky-atmosphere-sun": [0, 80],
        "sky-atmosphere-sun-intensity": 12,
      },
    });
  }
  try {
    if (map.getSource("composite") && !map.getLayer("predios-3d")) {
      map.addLayer({
        id: "predios-3d",
        source: "composite",
        "source-layer": "building",
        filter: ["==", "extrude", "true"],
        type: "fill-extrusion",
        minzoom: 14.5,
        paint: {
          "fill-extrusion-color": "#d6d3d1",
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "min_height"],
          "fill-extrusion-opacity": 0.78,
        },
      });
    }
  } catch {
    /* estilo sem prédios: segue sem eles */
  }
  if (!map.getSource("rota-toda")) {
    map.addSource("rota-toda", { type: "geojson", data: lineFeature(full) });
    map.addSource("rota-feita", { type: "geojson", data: lineFeature(done) });
    map.addLayer({
      id: "rota-toda-borda",
      type: "line",
      source: "rota-toda",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#000000", "line-width": 9, "line-opacity": 0.3 },
    });
    map.addLayer({
      id: "rota-toda-linha",
      type: "line",
      source: "rota-toda",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#f97316", "line-width": 5, "line-opacity": 0.55 },
    });
    map.addLayer({
      id: "rota-feita-borda",
      type: "line",
      source: "rota-feita",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": 10, "line-opacity": 0.9 },
    });
    map.addLayer({
      id: "rota-feita-linha",
      type: "line",
      source: "rota-feita",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#f97316", "line-width": 6 },
    });
  }
}

/** Boneco: foto de perfil numa bolha, com "pé" apontando o chão e emoji da modalidade. */
function makeAvatarElement(avatarUrl: string | null, activityType: string | null): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText = "position:relative;width:56px;height:72px;pointer-events:none";
  const bubble = document.createElement("div");
  bubble.style.cssText =
    "width:52px;height:52px;border-radius:9999px;border:3px solid #f97316;background:#fff;overflow:hidden;box-shadow:0 8px 18px rgba(0,0,0,.55);display:grid;place-items:center;font-size:26px";
  if (avatarUrl) {
    const img = document.createElement("img");
    img.src = avatarUrl;
    img.alt = "";
    img.style.cssText = "width:100%;height:100%;object-fit:cover";
    img.onerror = () => {
      img.remove();
      bubble.textContent = ACTIVITY_EMOJI[activityType ?? ""] ?? "📍";
    };
    bubble.appendChild(img);
  } else {
    bubble.textContent = ACTIVITY_EMOJI[activityType ?? ""] ?? "📍";
  }
  const foot = document.createElement("div");
  foot.style.cssText =
    "position:absolute;left:50%;bottom:6px;transform:translateX(-50%);width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-top:15px solid #f97316";
  const badge = document.createElement("div");
  badge.textContent = ACTIVITY_EMOJI[activityType ?? ""] ?? "📍";
  badge.style.cssText =
    "position:absolute;right:-4px;top:-6px;background:#fff;border-radius:9999px;width:24px;height:24px;display:grid;place-items:center;font-size:14px;box-shadow:0 2px 6px rgba(0,0,0,.4)";
  el.append(bubble, foot, badge);
  return el;
}

function fitAll(map: mapboxgl.Map, route: Route3D, duration = 0) {
  if (route.points.length === 0) return;
  const b = new mapboxgl.LngLatBounds();
  for (const p of route.points) b.extend([p.lng, p.lat]);
  map.fitBounds(b, {
    padding: { top: 110, bottom: 230, left: 40, right: 40 },
    pitch: 55,
    bearing: -20,
    duration,
    maxZoom: 16,
  });
}

type SceneHandle = {
  map: mapboxgl.Map;
  avatar: mapboxgl.Marker;
  setDone: (c: LngLat[]) => void;
  setFull: (c: LngLat[]) => void;
  setStyle: (s: Style3D) => void;
  destroy: () => void;
};

/** Cria o mapa 3D. Devolve null (com motivo) se o aparelho/chave não permitirem. */
function createScene(opts: {
  container: HTMLDivElement;
  route: Route3D;
  avatarUrl: string | null;
  activityType: string | null;
  style: Style3D;
  onReady: () => void;
  onFail: (msg: string) => void;
  onUserMove: () => void;
  /** Permite copiar o quadro do mapa para gravar vídeo (usa um pouco mais de memória). */
  recordable?: boolean;
}): SceneHandle | null {
  const token = getMapboxToken();
  if (!token) {
    opts.onFail("O mapa 3D ainda não está configurado neste app.");
    return null;
  }
  if (!webglAvailable()) {
    opts.onFail("Este aparelho não suporta o mapa 3D. Use o replay normal.");
    return null;
  }
  mapboxgl.accessToken = token;
  const first = opts.route.points[0] ?? { lat: -15, lng: -47 };
  let fullCoords = toCoords(opts.route.points);
  let doneCoords: LngLat[] = [];
  const map = new mapboxgl.Map({
    container: opts.container,
    style: STYLE_URL[opts.style],
    center: [first.lng, first.lat],
    zoom: 14,
    pitch: 55,
    maxPitch: 80,
    antialias: true,
    preserveDrawingBuffer: opts.recordable === true,
    attributionControl: false,
    fadeDuration: 0,
  });
  map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");
  map.on("style.load", () => addScene(map, thin(fullCoords), thin(doneCoords)));
  map.on("load", () => {
    map.resize();
    fitAll(map, opts.route, 0);
    opts.onReady();
  });
  map.on("error", (e) => {
    const status = (e as { error?: { status?: number } }).error?.status;
    if (status === 401 || status === 403) opts.onFail("A chave do mapa 3D foi recusada.");
  });
  const canvas = map.getCanvas();
  canvas.addEventListener("webglcontextlost", (ev) => {
    ev.preventDefault();
    opts.onFail("O 3D foi interrompido pelo aparelho. Feche e abra de novo.");
  });
  // Gesto do usuário (arrastar, girar, inclinar, zoom) = modo livre.
  const userEvent = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) opts.onUserMove();
  };
  map.on("dragstart", userEvent);
  map.on("rotatestart", userEvent);
  map.on("pitchstart", userEvent);
  map.on("zoomstart", userEvent);

  const avatar = new mapboxgl.Marker({
    element: makeAvatarElement(opts.avatarUrl, opts.activityType),
    anchor: "bottom",
    pitchAlignment: "viewport",
    rotationAlignment: "viewport",
  })
    .setLngLat([first.lng, first.lat])
    .addTo(map);

  // O tamanho do contêiner pode mudar depois de criado (tela girada, layout
  // terminando de montar): sempre reajusta o mapa ao tamanho real.
  const resizeObs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
  resizeObs?.observe(opts.container);
  setTimeout(() => map.resize(), 300);

  return {
    map,
    avatar,
    setDone: (c) => {
      doneCoords = c;
      const src = map.getSource("rota-feita") as mapboxgl.GeoJSONSource | undefined;
      src?.setData(lineFeature(thin(c)));
    },
    setFull: (c) => {
      fullCoords = c;
      const src = map.getSource("rota-toda") as mapboxgl.GeoJSONSource | undefined;
      src?.setData(lineFeature(thin(c)));
    },
    setStyle: (s) => map.setStyle(STYLE_URL[s]),
    destroy: () => {
      try {
        resizeObs?.disconnect();
        avatar.remove();
        map.remove();
      } catch {
        /* já removido */
      }
    },
  };
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

// =====================================================================
// REPLAY 3D
// =====================================================================
export default function Replay3D({
  path,
  activityType,
  avatarUrl,
  totalSeconds,
  elevationGain,
  onClose,
}: {
  path: LatLng[];
  activityType: string | null;
  avatarUrl: string | null;
  /** Tempo da atividade (exibido no replay). */
  totalSeconds: number;
  elevationGain?: number | null;
  onClose: () => void;
}) {
  const route = useMemo(() => buildRoute3D(path), [path]);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [camMode, setCamMode] = useState<CameraMode>("seguir");
  const [style3d, setStyle3d] = useState<Style3D>("satelite");
  const [altitude, setAltitude] = useState<number | null>(null);
  const [street, setStreet] = useState<StreetPhoto | "none" | "loading" | null>(null);

  const progressRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const camRef = useRef<CameraMode>("seguir");
  const bearingRef = useRef(0);
  const elapsedRef = useRef(0);
  const lastDoneRef = useRef(0);
  const lastHudRef = useRef(0);

  // Exportação em vídeo.
  const qc = useQueryClient();
  const videoOk = useMemo(() => canExportVideo(), []);
  const [recording, setRecording] = useState(false);
  const [recPct, setRecPct] = useState(0);
  const [video, setVideo] = useState<{ blob: Blob; url: string } | null>(null);
  const [caption, setCaption] = useState("Meu percurso em 3D no OutVitar 🏔️");
  const [publishing, setPublishing] = useState(false);
  const [sharingVideo, setSharingVideo] = useState(false);
  const [igBusy, setIgBusy] = useState(false);
  const igAppId = useInstagramAppId();
  const recordingRef = useRef(false);
  const recDurRef = useRef(30000);
  const cancelRecRef = useRef(false);
  const posRef = useRef<{ lat: number; lng: number } | null>(null);
  const altRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (video?.url) URL.revokeObjectURL(video.url);
    },
    [video],
  );

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    camRef.current = camMode;
  }, [camMode]);

  const render = useCallback(
    (p: number, now: number) => {
      const scene = sceneRef.current;
      if (!scene || route.points.length < 2) return;
      const d = p * route.total;
      const pos = pointAtDistance(route, d);
      scene.avatar.setLngLat([pos.lng, pos.lat]);
      posRef.current = { lat: pos.lat, lng: pos.lng };

      if (now - lastDoneRef.current > 140 || p >= 1 || p <= 0) {
        lastDoneRef.current = now;
        let idx = 0;
        while (idx < route.cumulative.length - 1 && route.cumulative[idx + 1] <= d) idx++;
        const coords = toCoords(route.points.slice(0, idx + 1));
        coords.push([pos.lng, pos.lat]);
        scene.setDone(coords);
      }

      if (camRef.current !== "livre") {
        bearingRef.current = smoothBearing(bearingRef.current, lookAheadBearing(route, d, 80), 0.1);
        const cam = cameraFor(camRef.current, { ...pos, bearing: bearingRef.current }, elapsedRef.current);
        scene.map.jumpTo({ center: [pos.lng, pos.lat], bearing: cam.bearing, pitch: cam.pitch, zoom: cam.zoom });
      }

      if (now - lastHudRef.current > 250) {
        lastHudRef.current = now;
        try {
          const a = scene.map.queryTerrainElevation([pos.lng, pos.lat]);
          const alt = typeof a === "number" && Number.isFinite(a) ? Math.round(a) : null;
          altRef.current = alt;
          setAltitude(alt);
        } catch {
          altRef.current = null;
          setAltitude(null);
        }
        setProgress(p);
      }
    },
    [route],
  );

  // Cria o mapa.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const scene = createScene({
      container,
      route,
      avatarUrl,
      activityType,
      style: "satelite",
      recordable: true,
      onReady: () => setReady(true),
      onFail: (m) => setError(m),
      onUserMove: () => {
        if (camRef.current !== "livre") setCamMode("livre");
      },
    });
    sceneRef.current = scene;
    return () => {
      scene?.destroy();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // Animação.
  useEffect(() => {
    if (!playing) return;
    playingRef.current = true;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (!playingRef.current) return;
      const dt = now - last;
      last = now;
      elapsedRef.current += dt;
      const dur = recordingRef.current
        ? recDurRef.current
        : speedMultiplierSeconds(route.total, speedRef.current) * 1000;
      progressRef.current = Math.min(1, progressRef.current + dt / dur);
      render(progressRef.current, now);
      if (progressRef.current >= 1) {
        playingRef.current = false;
        setProgress(1);
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      playingRef.current = false;
      cancelAnimationFrame(raf);
    };
  }, [playing, route, render]);

  const play = () => {
    if (!ready) return;
    if (progressRef.current >= 1) progressRef.current = 0;
    if (camRef.current === "livre") setCamMode("seguir");
    setPlaying(true);
  };
  const restart = () => {
    setPlaying(false);
    progressRef.current = 0;
    setProgress(0);
    render(0, performance.now());
    const s = sceneRef.current;
    if (s) fitAll(s.map, route, 600);
  };
  const seek = (p: number) => {
    progressRef.current = p;
    setProgress(p);
    render(p, performance.now());
  };
  const changeStyle = (s: Style3D) => {
    setStyle3d(s);
    sceneRef.current?.setStyle(s);
  };
  const streetHere = async () => {
    const pos = pointAtDistance(route, progressRef.current * route.total);
    setStreet("loading");
    try {
      const photo = await fetchStreetPhoto(pos.lat, pos.lng, 60);
      setStreet(photo ?? "none");
    } catch {
      setStreet("none");
    }
  };

  const startRecording = async () => {
    const scene = sceneRef.current;
    if (!scene || !ready || recordingRef.current) return;
    const mime = pickVideoMimeType();
    if (!videoOk || !mime) {
      toast.error("Este aparelho não consegue gerar vídeo. Use o compartilhar imagem.");
      return;
    }
    cancelRecRef.current = false;
    setPlaying(false);
    playingRef.current = false;
    setRecPct(0);
    setRecording(true);
    setCamMode("seguir");
    camRef.current = "seguir";
    progressRef.current = 0;
    elapsedRef.current = 0;
    bearingRef.current = lookAheadBearing(route, 0, 80);
    render(0, performance.now());
    const avatarImg = await loadAvatarImage(avatarUrl);
    // Dá tempo do relevo e das imagens do ponto inicial carregarem.
    await new Promise((r) => setTimeout(r, 1200));
    if (cancelRecRef.current) {
      setRecording(false);
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = VW;
    canvas.height = VH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setRecording(false);
      toast.error("Não foi possível iniciar a gravação.");
      return;
    }
    let recorder: MediaRecorder;
    const chunks: Blob[] = [];
    try {
      const stream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
    } catch {
      setRecording(false);
      toast.error("Não foi possível iniciar a gravação.");
      return;
    }
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const finished = new Promise<Blob | null>((resolve) => {
      recorder.onstop = () =>
        resolve(cancelRecRef.current || chunks.length === 0 ? null : new Blob(chunks, { type: mime.split(";")[0] }));
    });

    const emoji = ACTIVITY_EMOJI[activityType ?? ""] ?? "📍";
    recDurRef.current = recordingDurationMs(route.total);
    recordingRef.current = true;
    recorder.start(500);
    let raf = 0;
    const loop = () => {
      const p = progressRef.current;
      drawVideoFrame(
        ctx,
        scene.map,
        posRef.current,
        avatarImg,
        emoji,
        { distKm: (p * route.total) / 1000, seconds: p * totalSeconds, altitude: altRef.current, progress: p },
        fmtTime,
      );
      if (recordingRef.current) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    setPlaying(true);

    await new Promise<void>((resolve) => {
      const iv = setInterval(() => {
        setRecPct(progressRef.current);
        if (progressRef.current >= 1 || cancelRecRef.current) {
          clearInterval(iv);
          resolve();
        }
      }, 200);
    });
    // Segura o último quadro por um instante.
    if (!cancelRecRef.current) await new Promise((r) => setTimeout(r, 1300));
    recordingRef.current = false;
    cancelAnimationFrame(raf);
    try {
      recorder.stop();
    } catch {
      /* já parou */
    }
    const blob = await finished;
    setPlaying(false);
    setRecording(false);
    if (blob) setVideo({ blob, url: URL.createObjectURL(blob) });
    else if (!cancelRecRef.current) toast.error("O vídeo saiu vazio. Tente de novo.");
  };

  const cancelRecording = () => {
    cancelRecRef.current = true;
    playingRef.current = false;
    setPlaying(false);
  };

  const videoExt = video?.blob.type.includes("mp4") ? "mp4" : "webm";
  const shareVideo = async () => {
    if (!video) return;
    setSharingVideo(true);
    try {
      await shareContent({
        file: video.blob,
        fileName: `outvitar-3d.${videoExt}`,
        title: "Meu percurso em 3D no OutVitar",
        text: `${caption} #OutVitar`,
      });
    } catch {
      toast.error("Não foi possível compartilhar.");
    } finally {
      setSharingVideo(false);
    }
  };

  const postVideoInstagram = async () => {
    if (!video) return;
    setIgBusy(true);
    try {
      const r = await postToInstagram({ blob: video.blob, appId: igAppId });
      if (r !== "stories") {
        if (r.fallback === "webm-android") {
          toast.info("No Android o Instagram não aceita este formato direto. Escolha o Instagram no menu a seguir.");
        } else if (r.fallback === "instagram-indisponivel") {
          toast.info("Não achei o Instagram neste aparelho. Abrindo o menu de compartilhar.");
        }
        await shareVideo();
      }
    } catch {
      toast.error("Não foi possível abrir o Instagram.");
    } finally {
      setIgBusy(false);
    }
  };

  const publishVideo = async () => {
    if (!video) return;
    setPublishing(true);
    try {
      const file = new File([video.blob], `outvitar-3d.${videoExt}`, { type: video.blob.type });
      const url = await uploadCommunityPostVideo(file);
      const category: CommunityPostCategory =
        activityType === "pedalada" || activityType === "caminhada" || activityType === "trilha"
          ? (activityType as CommunityPostCategory)
          : "outro";
      await createCommunityPost({
        text: caption.trim() || "Meu percurso em 3D no OutVitar 🏔️",
        category,
        video_url: url,
        media: [{ type: "video", url }],
      });
      void qc.invalidateQueries({ queryKey: ["community-posts"] });
      toast.success("Publicado na comunidade! 🎉");
      setVideo(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível publicar.");
    } finally {
      setPublishing(false);
    }
  };

  const distKm = (progress * route.total) / 1000;
  const seconds = progress * totalSeconds;

  return (
    <div className="fixed inset-0 z-[70] bg-black">
      {/* O CSS do Mapbox põe `position: relative` no contêiner do mapa, o que
          anulava o `absolute inset-0` e deixava o mapa com altura quase zero.
          Tamanho explícito (inline) resolve. */}
      <div ref={containerRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }} />

      {!ready && !error && (
        <div className="absolute inset-0 grid place-items-center bg-black/70 text-white">
          <div className="flex flex-col items-center gap-2 text-sm">
            <Loader2 className="animate-spin" /> Carregando o relevo em 3D…
          </div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 grid place-items-center bg-black/85 px-8 text-center text-white">
          <div>
            <div className="text-4xl">🗺️</div>
            <p className="mt-2 text-sm">{error}</p>
            <button onClick={onClose} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">
              Voltar
            </button>
          </div>
        </div>
      )}

      {/* Topo: dados do ponto atual + fechar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[calc(var(--sat,0px)+12px)]">
        <div className="pointer-events-auto flex gap-2 rounded-2xl bg-black/55 px-3 py-2 text-white backdrop-blur">
          <Hud label="Distância" value={`${distKm.toFixed(2)} km`} />
          <Hud label="Tempo" value={fmtTime(seconds)} />
          <Hud label="Altitude" value={altitude != null ? `${altitude} m` : "—"} />
          {elevationGain ? <Hud label="Subida" value={`${Math.round(elevationGain)} m`} /> : null}
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur"
        >
          <X size={18} />
        </button>
      </div>

      {/* Base: controles */}
      <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/85 to-transparent p-4 pb-[calc(var(--sab,0px)+16px)] text-white">
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(progress * 1000)}
          onChange={(e) => seek(Number(e.target.value) / 1000)}
          className="w-full accent-[#f97316]"
          aria-label="Posição no trajeto"
        />
        <div className="flex items-center gap-2">
          <button
            onClick={playing ? () => setPlaying(false) : play}
            disabled={!ready}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#f97316] text-white disabled:opacity-50"
            aria-label={playing ? "Pausar" : "Reproduzir"}
          >
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button onClick={restart} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15" aria-label="Recomeçar">
            <RotateCcw size={16} />
          </button>
          <div className="flex gap-1">
            {[1, 2, 4].map((s) => (
              <Chip key={s} on={speed === s} onClick={() => setSpeed(s)}>
                {s}x
              </Chip>
            ))}
          </div>
          <div className="ml-auto flex gap-1">
            <Chip on={camMode === "seguir"} onClick={() => setCamMode("seguir")}>
              Seguir
            </Chip>
            <Chip on={camMode === "orbita"} onClick={() => setCamMode("orbita")}>
              Órbita
            </Chip>
            <Chip on={camMode === "livre"} onClick={() => setCamMode("livre")}>
              Livre
            </Chip>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <Chip on={style3d === "satelite"} onClick={() => changeStyle("satelite")}>
            Satélite
          </Chip>
          <Chip on={style3d === "outdoors"} onClick={() => changeStyle("outdoors")}>
            Mapa
          </Chip>
          <Chip
            on={false}
            onClick={() => {
              const s = sceneRef.current;
              if (s) fitAll(s.map, route, 800);
              setCamMode("livre");
            }}
          >
            Visão geral
          </Chip>
          {videoOk && (
            <button
              onClick={startRecording}
              disabled={!ready || recording}
              className="flex items-center gap-1 rounded-full bg-[#f97316] px-3 py-1.5 font-bold text-white disabled:opacity-50"
            >
              🎬 Gerar vídeo
            </button>
          )}
          {getMapillaryToken() && (
            <button
              onClick={streetHere}
              className="ml-auto flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 font-semibold"
            >
              <Camera size={13} /> Rua aqui
            </button>
          )}
        </div>
      </div>

      {/* Gravando o vídeo: bloqueia toques e mostra o andamento. */}
      {recording && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-end bg-transparent pb-[calc(var(--sab,0px)+28px)]">
          <div className="w-[88%] max-w-sm rounded-2xl bg-black/70 p-4 text-center text-white backdrop-blur">
            <div className="text-sm font-semibold">🎬 Gravando o vídeo em 3D…</div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
              <div className="h-full bg-[#f97316]" style={{ width: `${Math.round(recPct * 100)}%` }} />
            </div>
            <div className="mt-1 text-[11px] text-white/70">Deixe esta tela aberta até terminar.</div>
            <button onClick={cancelRecording} className="mt-3 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Vídeo pronto: ver, compartilhar nas redes ou publicar na comunidade. */}
      {video && (
        <div className="absolute inset-0 z-30 overflow-y-auto bg-black/95 p-4 pt-[calc(var(--sat,0px)+16px)] text-white">
          <div className="mx-auto max-w-sm">
            <div className="flex items-center justify-between">
              <div className="font-display text-lg font-semibold">Seu vídeo em 3D ✨</div>
              <button
                onClick={() => setVideo(null)}
                aria-label="Fechar"
                className="grid h-9 w-9 place-items-center rounded-full bg-white/15"
              >
                <X size={16} />
              </button>
            </div>
            <video
              src={video.url}
              className="mt-3 aspect-[9/16] w-full rounded-2xl bg-black object-cover"
              controls
              playsInline
              autoPlay
              loop
              muted
            />
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={2}
              maxLength={500}
              className="mt-3 w-full rounded-xl bg-white/10 p-3 text-sm text-white outline-none placeholder:text-white/50"
              placeholder="Escreva uma legenda…"
            />
            <button
              onClick={shareVideo}
              disabled={sharingVideo || publishing}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] py-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {sharingVideo ? <Loader2 size={16} className="animate-spin" /> : null}
              📲 Compartilhar nas redes (Instagram, WhatsApp…)
            </button>
            {Capacitor.isNativePlatform() && (
              <button
                onClick={postVideoInstagram}
                disabled={sharingVideo || publishing || igBusy}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] py-3.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {igBusy ? <Loader2 size={16} className="animate-spin" /> : null}
                📸 Postar no Instagram (Stories)
              </button>
            )}
            <button
              onClick={publishVideo}
              disabled={sharingVideo || publishing}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3.5 text-sm font-bold text-black disabled:opacity-60"
            >
              {publishing ? <Loader2 size={16} className="animate-spin" /> : null}
              👥 Publicar na comunidade
            </button>
            <button onClick={() => setVideo(null)} className="mt-2 w-full py-2 text-xs font-medium text-white/70">
              Descartar
            </button>
          </div>
        </div>
      )}

      {street && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/80 p-4" onClick={() => setStreet(null)}>
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-card text-foreground">
            {street === "loading" ? (
              <div className="grid h-48 place-items-center">
                <Loader2 className="animate-spin" />
              </div>
            ) : street === "none" ? (
              <div className="p-6 text-center text-sm">
                Sem foto de rua perto deste ponto. A cobertura é feita por colaboradores e é bem menor em trilhas.
              </div>
            ) : (
              <>
                <img src={street.url} alt="Foto da rua" className="w-full" />
                <div className="p-2 text-center text-[10px] text-muted-foreground">
                  © Mapillary, CC BY-SA. Toque para fechar.
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Hud({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-1 text-center">
      <div className="text-[9px] font-semibold uppercase tracking-wide text-white/70">{label}</div>
      <div className="font-display text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#f97316] text-white" : "bg-white/15 text-white"}`}
    >
      {children}
    </button>
  );
}

// =====================================================================
// 3D AO VIVO (durante a gravação) — experimental
// =====================================================================
export function Live3DMap({
  path,
  current,
  activityType,
  avatarUrl,
  height = 320,
  onUnavailable,
}: {
  path: LatLng[];
  current: LatLng | null;
  activityType: string | null;
  avatarUrl: string | null;
  height?: number;
  /** Chamado quando o 3D não puder ser usado (volta para o mapa 2D). */
  onUnavailable?: (msg: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [free, setFree] = useState(false);
  const freeRef = useRef(false);
  const bearingRef = useRef(0);
  const lastPtsRef = useRef(0);
  const lastCamRef = useRef(0);
  const pathRef = useRef(path);
  pathRef.current = path;
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const startRoute = buildRoute3D(
      pathRef.current.length > 0 ? pathRef.current : currentRef.current ? [currentRef.current] : [],
    );
    const scene = createScene({
      container,
      route: startRoute,
      avatarUrl,
      activityType,
      style: "satelite",
      onReady: () => {
        const c = currentRef.current;
        if (c) scene?.map.jumpTo({ center: [c.lng, c.lat], pitch: 60, zoom: 16 });
        setReady(true);
      },
      onFail: (m) => onUnavailable?.(m),
      onUserMove: () => {
        freeRef.current = true;
        setFree(true);
      },
    });
    if (!scene) return;
    sceneRef.current = scene;
    return () => {
      scene.destroy();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Atualiza trajeto e câmera no máximo a cada ~2 s (poupa bateria).
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !ready || !current) return;
    scene.avatar.setLngLat([current.lng, current.lat]);
    const now = Date.now();
    if (now - lastPtsRef.current > 2000) {
      lastPtsRef.current = now;
      const coords = toCoords(path);
      scene.setDone(coords);
      scene.setFull(coords);
    }
    if (!freeRef.current && now - lastCamRef.current > 2000) {
      lastCamRef.current = now;
      const prev = path.length >= 3 ? path[path.length - 3] : null;
      if (prev) {
        const route = buildRoute3D([prev, current]);
        if (route.total > 2) bearingRef.current = smoothBearing(bearingRef.current, pointAtDistance(route, 1).bearing, 0.5);
      }
      scene.map.easeTo({
        center: [current.lng, current.lat],
        bearing: bearingRef.current,
        pitch: 62,
        zoom: 16.2,
        duration: 1600,
        essential: true,
      });
    }
  }, [current, path, ready]);

  return (
    <div className="relative overflow-hidden rounded-2xl" style={{ height }}>
      <div ref={containerRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }} />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center bg-black/60 text-xs text-white">
          <Loader2 className="animate-spin" />
        </div>
      )}
      {ready && free && (
        <button
          onClick={() => {
            freeRef.current = false;
            setFree(false);
          }}
          className="absolute bottom-3 right-3 rounded-full bg-[#f97316] px-3 py-1.5 text-xs font-bold text-white shadow"
        >
          Seguir
        </button>
      )}
    </div>
  );
}
