// Gerador de "story" 9:16 (1080×1920) para compartilhar a atividade estilo
// TrivLock/Strava: fundo premium, o TRAJETO desenhado em laranja (sem depender
// de tiles/Leaflet — confiável no WebView Android), marca OUTVITAR e as
// métricas grandes sobrepostas. Client-side via <canvas>, exporta WebP.
//
// Por que desenhar o trajeto no canvas (e não capturar o mapa Leaflet):
// capturar o WebView/Leaflet para um canvas é frágil (tiles CORS, timing) e
// já é evitado no projeto. Aqui projetamos os pontos lat/lng num retângulo do
// canvas com Web Mercator simples — resultado nítido e determinístico.

import { haversineMeters } from "@/lib/haversine";

export type StoryLatLng = { lat: number; lng: number };

export type StoryMetric = { label: string; value: string };

/** Formatos de compartilhamento (inspirados nos do Strava). */
export type StoryStyle =
  | "completo" // fundo + marca + trajeto + métricas grandes
  | "foto-stats" // foto limpa + trajeto + lista de estatísticas com pontilhado
  | "linha" // foto limpa + uma linha discreta de estatísticas
  | "gigante" // número da distância gigante
  | "adesivo-stats" // PNG transparente só com as estatísticas
  | "adesivo-trajeto"; // PNG transparente com trajeto + estatísticas

export const STORY_STYLES: { id: StoryStyle; label: string; hint: string; transparent: boolean }[] = [
  { id: "completo", label: "Completo", hint: "Trajeto e métricas grandes", transparent: false },
  { id: "foto-stats", label: "Foto + estatísticas", hint: "Sua foto com o trajeto e a lista", transparent: false },
  { id: "linha", label: "Linha discreta", hint: "Foto limpa, números pequenos", transparent: false },
  { id: "gigante", label: "Número gigante", hint: "A distância em destaque", transparent: false },
  { id: "adesivo-stats", label: "Adesivo: números", hint: "PNG transparente para pôr sobre qualquer foto", transparent: true },
  { id: "adesivo-trajeto", label: "Adesivo: trajeto", hint: "PNG transparente com trajeto e números", transparent: true },
];

export function isTransparentStyle(style: StoryStyle): boolean {
  return STORY_STYLES.find((s) => s.id === style)?.transparent ?? false;
}

export type StoryInput = {
  /** Formato do story. Padrão: "completo". */
  style?: StoryStyle;
  path: StoryLatLng[];
  activityName?: string | null;
  /** Métricas grandes (ex.: distância, tempo, elevação, ritmo/velocidade). */
  metrics: StoryMetric[];
  /** Foto/imagem de fundo opcional (ex.: foto da atividade). */
  backgroundUrl?: string | null;
};

const W = 1080;
const H = 1920;
// Marca abaixo da faixa do Instagram/WhatsApp (barra de progresso + foto e
// nome de quem postou ocupam ~ os 250 px do topo do story).
const BRAND_Y = 330;
const QUALITY = 0.92;
const ACCENT = "#f97316"; // laranja TrivLock
const TEXT = "#f8fafc";

/** Projeção Web Mercator (só a parte necessária para caber num retângulo). */
function project(lat: number, lng: number): { x: number; y: number } {
  const x = (lng + 180) / 360;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  return { x, y };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Falha ao carregar imagem: ${url}`));
    img.src = url;
  });
}

/** Desenha um fundo gradiente escuro premium (fallback / base sob a foto). */
function drawGradientBackground(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b3d2e");
  g.addColorStop(0.55, "#0f172a");
  g.addColorStop(1, "#020617");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawImageCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, shade = 0.55) {
  const cr = W / H;
  const ir = img.width / img.height;
  let dw: number, dh: number, ox = 0, oy = 0;
  if (ir > cr) {
    dh = H; dw = dh * ir; ox = (W - dw) / 2;
  } else {
    dw = W; dh = dw / ir; oy = (H - dh) / 2;
  }
  ctx.drawImage(img, ox, oy, dw, dh);
  // Escurece para legibilidade.
  if (shade > 0) {
    ctx.fillStyle = `rgba(2, 6, 23, ${shade})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/** Degradê escuro nas bordas (topo e base) para o texto aparecer sobre foto clara. */
function drawEdgeShade(ctx: CanvasRenderingContext2D) {
  const top = ctx.createLinearGradient(0, 0, 0, 520);
  top.addColorStop(0, "rgba(0,0,0,0.45)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 520);
  const bottom = ctx.createLinearGradient(0, H - 760, 0, H);
  bottom.addColorStop(0, "rgba(0,0,0,0)");
  bottom.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = bottom;
  ctx.fillRect(0, H - 760, W, 760);
}

type RouteBox = { x: number; y: number; w: number; h: number };
type RouteOptions = { box?: RouteBox; line?: number; halo?: boolean; markers?: boolean };

/** Desenha o trajeto laranja projetado dentro de um retângulo central. */
function drawRoute(ctx: CanvasRenderingContext2D, path: StoryLatLng[], opts: RouteOptions = {}) {
  if (path.length < 2) return;
  const lineW = opts.line ?? 14;
  const withHalo = opts.halo ?? true;
  const withMarkers = opts.markers ?? true;
  const pts = path.map((p) => project(p.lat, p.lng));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const spanX = maxX - minX || 1e-9;
  const spanY = maxY - minY || 1e-9;

  // Área de desenho do trajeto (deixa espaço p/ métricas embaixo e marca no topo).
  const defaultBox: RouteBox = { x: 90, y: BRAND_Y + 110, w: W - 180, h: 1250 - (BRAND_Y + 110) };
  const { x: boxX, y: boxY, w: boxW, h: boxH } = opts.box ?? defaultBox;
  const scale = Math.min(boxW / spanX, boxH / spanY);
  const drawW = spanX * scale;
  const drawH = spanY * scale;
  const offX = boxX + (boxW - drawW) / 2;
  const offY = boxY + (boxH - drawH) / 2;

  const toXY = (p: { x: number; y: number }) => ({
    x: offX + (p.x - minX) * scale,
    y: offY + (p.y - minY) * scale,
  });

  // Sombra/halo do trajeto.
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (withHalo) {
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = lineW + 8;
    ctx.beginPath();
    pts.forEach((p, i) => { const q = toXY(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.stroke();
  }

  // Linha laranja principal.
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = lineW;
  ctx.beginPath();
  pts.forEach((p, i) => { const q = toXY(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
  ctx.stroke();
  ctx.restore();

  if (!withMarkers) return;

  // Marcadores início (verde) e fim (branco).
  const start = toXY(pts[0]);
  const end = toXY(pts[pts.length - 1]);
  ctx.fillStyle = "#22c55e";
  ctx.beginPath(); ctx.arc(start.x, start.y, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(end.x, end.y, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.arc(end.x, end.y, 8, 0, Math.PI * 2); ctx.fill();
}

function drawBrand(ctx: CanvasRenderingContext2D, activityName?: string | null) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 12;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = TEXT;
  ctx.font = "800 60px sans-serif";
  ctx.fillText("OUTVITAR", 90, BRAND_Y);
  ctx.font = "600 34px sans-serif";
  ctx.fillStyle = "rgba(248,250,252,0.8)";
  ctx.fillText("O QUE VOCÊ VIVEU NINGUÉM ROUBA", 90, BRAND_Y + 50);
  if (activityName) {
    ctx.textAlign = "right";
    ctx.fillStyle = ACCENT;
    ctx.font = "700 40px sans-serif";
    ctx.fillText(activityName.toUpperCase(), W - 90, BRAND_Y);
  }
  ctx.restore();
}

/** Desenha as métricas grandes na base, em duas colunas. */
function drawMetrics(ctx: CanvasRenderingContext2D, metrics: StoryMetric[]) {
  const baseY = 1360;
  const rowH = 150;
  const colW = (W - 180) / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 10;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  metrics.slice(0, 6).forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 90 + col * colW;
    const y = baseY + row * rowH;
    ctx.fillStyle = ACCENT;
    ctx.font = "700 30px sans-serif";
    ctx.fillText(m.label.toUpperCase(), x, y);
    ctx.fillStyle = TEXT;
    ctx.font = "800 76px sans-serif";
    ctx.fillText(m.value, x, y + 78);
  });
  ctx.restore();
}

function toBlob(canvas: HTMLCanvasElement, png = false): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob retornou null"))),
      png ? "image/png" : "image/webp",
      png ? undefined : QUALITY,
    );
  });
}

function shadowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = "left",
  shadow = true,
) {
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = align;
  if (shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Marca pequena (sem slogan), usada nos formatos limpos. */
function drawSmallBrand(ctx: CanvasRenderingContext2D, y: number, align: CanvasTextAlign = "center", shadow = true) {
  const x = align === "center" ? W / 2 : align === "left" ? 90 : W - 90;
  shadowText(ctx, "OUTVITAR", x, y, "800 44px sans-serif", TEXT, align, shadow);
}

/** Lista com pontilhado: "Distância ........ 10,40 km" (estilo Strava). */
function drawDottedStats(ctx: CanvasRenderingContext2D, metrics: StoryMetric[], baseY: number) {
  const left = 90;
  const right = W - 90;
  const rowH = 86;
  metrics.slice(0, 5).forEach((m, i) => {
    const y = baseY + i * rowH;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 12;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(248,250,252,0.92)";
    ctx.font = "500 44px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(m.label, left, y);
    const labelW = ctx.measureText(m.label).width;
    ctx.font = "800 48px sans-serif";
    ctx.textAlign = "right";
    const valueW = ctx.measureText(m.value).width;
    ctx.fillText(m.value, right, y);
    // Pontilhado entre o nome e o valor.
    ctx.font = "500 44px sans-serif";
    ctx.textAlign = "left";
    const dotW = ctx.measureText(" .").width || 14;
    const free = right - valueW - 24 - (left + labelW + 24);
    const n = Math.max(0, Math.floor(free / dotW));
    ctx.fillStyle = "rgba(248,250,252,0.55)";
    ctx.fillText(" .".repeat(n), left + labelW + 24, y);
    ctx.restore();
  });
}

/** Empilha as métricas centralizadas: rótulo pequeno + valor grande (adesivo). */
function drawStackedStats(
  ctx: CanvasRenderingContext2D,
  metrics: StoryMetric[],
  startY: number,
  opts: { valuePx: number; labelPx: number; gap: number; max: number; shadow: boolean },
) {
  metrics.slice(0, opts.max).forEach((m, i) => {
    const y = startY + i * opts.gap;
    shadowText(ctx, m.label, W / 2, y, `600 ${opts.labelPx}px sans-serif`, "rgba(248,250,252,0.92)", "center", opts.shadow);
    shadowText(ctx, m.value, W / 2, y + opts.valuePx * 0.92, `800 ${opts.valuePx}px sans-serif`, TEXT, "center", opts.shadow);
  });
}

/** Separa "5,98 km" em número e unidade. */
function splitValue(value: string): { num: string; unit: string } {
  const m = value.match(/^\s*([\d.,:]+)\s*(.*)$/);
  return m ? { num: m[1], unit: m[2] } : { num: value, unit: "" };
}

function drawStyleCompleto(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawBrand(ctx, input.activityName);
  drawRoute(ctx, input.path);
  drawMetrics(ctx, input.metrics);
}

function drawStyleFotoStats(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawEdgeShade(ctx);
  drawSmallBrand(ctx, BRAND_Y, "left");
  if (input.activityName) {
    shadowText(ctx, input.activityName.toUpperCase(), W - 90, BRAND_Y, "700 36px sans-serif", ACCENT, "right");
  }
  drawRoute(ctx, input.path, { box: { x: 140, y: 480, w: W - 280, h: 760 }, line: 12, halo: true, markers: false });
  drawDottedStats(ctx, input.metrics, 1420);
}

function drawStyleLinha(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawEdgeShade(ctx);
  drawSmallBrand(ctx, 1620);
  const items = input.metrics.slice(0, 3);
  const colW = (W - 180) / Math.max(1, items.length);
  items.forEach((m, i) => {
    const x = 90 + colW * i + colW / 2;
    shadowText(ctx, m.label, x, 1700, "500 30px sans-serif", "rgba(248,250,252,0.9)", "center");
    shadowText(ctx, m.value, x, 1756, "800 52px sans-serif", TEXT, "center");
  });
}

function drawStyleGigante(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawEdgeShade(ctx);
  drawSmallBrand(ctx, BRAND_Y);
  const first = input.metrics[0];
  if (first) {
    const { num, unit } = splitValue(first.value);
    shadowText(ctx, num, W / 2, 1010, "900 330px sans-serif", TEXT, "center");
    if (unit) shadowText(ctx, unit.toUpperCase(), W / 2, 1110, "800 80px sans-serif", ACCENT, "center");
  }
  if (input.activityName) {
    shadowText(ctx, input.activityName.toUpperCase(), W / 2, 1230, "700 44px sans-serif", "rgba(248,250,252,0.9)", "center");
  }
  const rest = input.metrics.slice(1, 4);
  const colW = (W - 180) / Math.max(1, rest.length);
  rest.forEach((m, i) => {
    const x = 90 + colW * i + colW / 2;
    shadowText(ctx, m.label.toUpperCase(), x, 1560, "700 28px sans-serif", ACCENT, "center");
    shadowText(ctx, m.value, x, 1630, "800 56px sans-serif", TEXT, "center");
  });
}

function drawStyleAdesivoStats(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawSmallBrand(ctx, 700);
  drawStackedStats(ctx, input.metrics, 800, { valuePx: 120, labelPx: 42, gap: 215, max: 4, shadow: true });
}

function drawStyleAdesivoTrajeto(ctx: CanvasRenderingContext2D, input: StoryInput) {
  drawRoute(ctx, input.path, { box: { x: 150, y: 380, w: W - 300, h: 760 }, line: 16, halo: true, markers: false });
  drawSmallBrand(ctx, 1290);
  drawStackedStats(ctx, input.metrics, 1360, { valuePx: 92, labelPx: 36, gap: 170, max: 3, shadow: true });
}

/** Gera o story 9:16 da atividade. Rejeita em falha (nunca imagem parcial). */
export async function generateActivityStory(input: StoryInput): Promise<Blob> {
  const style = input.style ?? "completo";
  const transparent = isTransparentStyle(style);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Contexto 2D indisponível para o story.");

  if (!transparent) {
    // Formatos limpos mostram a foto quase sem escurecer.
    const clean = style === "foto-stats" || style === "linha" || style === "gigante";
    if (input.backgroundUrl) {
      try {
        const img = await loadImage(input.backgroundUrl);
        drawImageCover(ctx, img, clean ? 0.12 : 0.55);
      } catch {
        drawGradientBackground(ctx);
      }
    } else {
      drawGradientBackground(ctx);
    }
  }

  switch (style) {
    case "foto-stats": drawStyleFotoStats(ctx, input); break;
    case "linha": drawStyleLinha(ctx, input); break;
    case "gigante": drawStyleGigante(ctx, input); break;
    case "adesivo-stats": drawStyleAdesivoStats(ctx, input); break;
    case "adesivo-trajeto": drawStyleAdesivoTrajeto(ctx, input); break;
    default: drawStyleCompleto(ctx, input);
  }

  return toBlob(canvas, transparent);
}

/** Extensão do arquivo conforme o tipo gerado (PNG para adesivos transparentes). */
export function storyFileName(blob: Blob): string {
  return blob.type === "image/png" ? "outvitar-adesivo.png" : "outvitar-story.webp";
}

/**
 * Distância total do trajeto em km (conveniência para o chamador montar as
 * métricas quando não tiver o total pronto).
 */
export function routeTotalKm(path: StoryLatLng[]): number {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += haversineMeters(path[i - 1], path[i]);
  return d / 1000;
}

