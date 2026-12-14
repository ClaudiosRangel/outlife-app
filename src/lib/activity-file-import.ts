// Importar atividade de relógio (COROS, Garmin, Polar, Suunto, Apple...) a
// partir do arquivo exportado: .FIT (binário, padrão dos relógios), .GPX ou
// .TCX. Funções PURAS (sem DOM/Supabase), testadas.
//
// Regras:
// - Precisa de pelo menos 2 pontos com GPS e horário.
// - Tempo em movimento: o do relógio (FIT session.total_timer_time) quando
//   existe; senão, soma só os trechos com deslocamento (>= 0,3 m/s).
// - Tempo total: do 1º ao último ponto (ou session.total_elapsed_time).
// - Distância: a do relógio quando existe; senão, soma Haversine.
// - Ganho de elevação: o do relógio quando existe; senão, o mesmo cálculo
//   suavizado da gravação do app.

import { haversineMeters } from "@/lib/haversine";
import { computeElevationGain } from "@/lib/elevation-gain";

export type ImportedPoint = { lat: number; lng: number; ts: number; alt?: number };

export type ImportedActivity = {
  format: "fit" | "gpx" | "tcx";
  name: string | null;
  activityType: string;
  points: ImportedPoint[];
  startTime: number;
  endTime: number;
  distanceMeters: number;
  movingSeconds: number;
  elapsedSeconds: number;
  elevationGain: number;
  route: GeoJSON.LineString;
};

export class ActivityImportError extends Error {}

const MIN_MOVING_SPEED = 0.3; // m/s

/** Modalidade do app a partir do texto/código do relógio. */
export function mapSport(raw: string | number | null | undefined): string {
  if (typeof raw === "number") {
    // FIT sport: 1 running, 2 cycling, 5 swimming, 11 walking, 17 hiking.
    if (raw === 1) return "corrida";
    if (raw === 2) return "pedalada";
    if (raw === 5) return "natacao";
    if (raw === 11) return "caminhada";
    if (raw === 17) return "trilha";
    return "outro";
  }
  const s = (raw ?? "").toLowerCase();
  if (/run|corr/.test(s)) return "corrida";
  if (/bik|cycl|ride|pedal|mtb/.test(s)) return "pedalada";
  if (/swim|nata/.test(s)) return "natacao";
  if (/hik|trail|trilh/.test(s)) return "trilha";
  if (/walk|camin/.test(s)) return "caminhada";
  return "outro";
}

/** Monta o resultado comum a todos os formatos. */
export function summarizeImport(input: {
  format: ImportedActivity["format"];
  name: string | null;
  activityType: string;
  points: ImportedPoint[];
  deviceDistance?: number | null;
  deviceMoving?: number | null;
  deviceElapsed?: number | null;
  deviceAscent?: number | null;
}): ImportedActivity {
  const pts = input.points
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Number.isFinite(p.ts))
    .filter((p) => p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180 && !(p.lat === 0 && p.lng === 0))
    .sort((a, b) => a.ts - b.ts);
  if (pts.length < 2) {
    throw new ActivityImportError("O arquivo não tem trajeto com GPS (precisa de pelo menos 2 pontos com localização e horário).");
  }
  let dist = 0;
  let moving = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = haversineMeters(pts[i - 1], pts[i]);
    const dt = (pts[i].ts - pts[i - 1].ts) / 1000;
    dist += d;
    if (dt > 0 && d / dt >= MIN_MOVING_SPEED) moving += dt;
  }
  const startTime = pts[0].ts;
  const endTime = pts[pts.length - 1].ts;
  const elapsedFromPoints = Math.round((endTime - startTime) / 1000);
  const elapsed = positive(input.deviceElapsed) ?? elapsedFromPoints;
  let movingSeconds = Math.round(positive(input.deviceMoving) ?? moving);
  if (movingSeconds > elapsed) movingSeconds = elapsed;
  if (movingSeconds <= 0) movingSeconds = elapsed;
  const alts = pts.map((p) => p.alt);
  const elevationGain = Math.round(
    positive(input.deviceAscent) ?? computeElevationGain(alts.map((a) => ({ altitude: a ?? null }))),
  );
  return {
    format: input.format,
    name: input.name,
    activityType: input.activityType,
    points: pts,
    startTime,
    endTime,
    distanceMeters: Math.round(positive(input.deviceDistance) ?? dist),
    movingSeconds,
    elapsedSeconds: Math.round(elapsed),
    elevationGain,
    route: { type: "LineString", coordinates: pts.map((p) => [p.lng, p.lat]) },
  };
}

function positive(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`));
  return m ? m[1].trim() : null;
}

// ---------------- GPX ----------------
export function parseGpxActivity(xml: string): ImportedActivity {
  const points: ImportedPoint[] = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1];
    const lat = parseFloat(attrs.match(/lat="([^"]+)"/)?.[1] ?? "");
    const lng = parseFloat(attrs.match(/lon="([^"]+)"/)?.[1] ?? "");
    const time = tag(m[2], "time");
    const ele = tag(m[2], "ele");
    const ts = time ? Date.parse(time) : NaN;
    points.push({ lat, lng, ts, alt: ele != null && Number.isFinite(parseFloat(ele)) ? parseFloat(ele) : undefined });
  }
  if (points.length > 0 && points.every((p) => !Number.isFinite(p.ts))) {
    throw new ActivityImportError("Este GPX não tem o horário de cada ponto (é uma rota, não uma atividade gravada).");
  }
  const trk = xml.match(/<trk>([\s\S]*?)<trkseg>/)?.[1] ?? "";
  return summarizeImport({
    format: "gpx",
    name: tag(trk, "name") ?? tag(xml, "name"),
    activityType: mapSport(tag(trk, "type")),
    points,
  });
}

// ---------------- TCX ----------------
export function parseTcxActivity(xml: string): ImportedActivity {
  const points: ImportedPoint[] = [];
  const re = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const b = m[1];
    const lat = parseFloat(tag(b, "LatitudeDegrees") ?? "");
    const lng = parseFloat(tag(b, "LongitudeDegrees") ?? "");
    const ts = Date.parse(tag(b, "Time") ?? "");
    const alt = parseFloat(tag(b, "AltitudeMeters") ?? "");
    points.push({ lat, lng, ts, alt: Number.isFinite(alt) ? alt : undefined });
  }
  let distance = 0;
  let timer = 0;
  const lapRe = /<Lap\b[\s\S]*?<\/Lap>/g;
  let lap: RegExpExecArray | null;
  while ((lap = lapRe.exec(xml)) !== null) {
    const head = lap[0].split("<Track>")[0];
    distance += parseFloat(tag(head, "DistanceMeters") ?? "0") || 0;
    timer += parseFloat(tag(head, "TotalTimeSeconds") ?? "0") || 0;
  }
  return summarizeImport({
    format: "tcx",
    name: tag(xml, "Notes"),
    activityType: mapSport(xml.match(/<Activity\s+Sport="([^"]+)"/)?.[1]),
    points,
    deviceDistance: distance,
    deviceMoving: timer,
  });
}

// ---------------- FIT ----------------
const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);
const SEMICIRCLE = 180 / 2 ** 31;

type FieldDef = { num: number; size: number; base: number };
type MsgDef = { global: number; little: boolean; fields: FieldDef[]; devSize: number };

function readField(view: DataView, pos: number, f: FieldDef, little: boolean): number | null {
  const t = f.base & 0x1f;
  const sizeOf: Record<number, number> = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1 };
  const bs = sizeOf[t];
  if (!bs || f.size < bs) return null;
  let v: number;
  switch (t) {
    case 1: v = view.getInt8(pos); return v === 0x7f ? null : v;
    case 0: case 2: case 13: v = view.getUint8(pos); return v === 0xff ? null : v;
    case 10: v = view.getUint8(pos); return v === 0 ? null : v;
    case 3: v = view.getInt16(pos, little); return v === 0x7fff ? null : v;
    case 4: v = view.getUint16(pos, little); return v === 0xffff ? null : v;
    case 11: v = view.getUint16(pos, little); return v === 0 ? null : v;
    case 5: v = view.getInt32(pos, little); return v === 0x7fffffff ? null : v;
    case 6: v = view.getUint32(pos, little); return v === 0xffffffff ? null : v;
    case 12: v = view.getUint32(pos, little); return v === 0 ? null : v;
    case 8: v = view.getFloat32(pos, little); return Number.isFinite(v) ? v : null;
    case 9: v = view.getFloat64(pos, little); return Number.isFinite(v) ? v : null;
    default: return null;
  }
}

export function parseFitActivity(buffer: ArrayBuffer): ImportedActivity {
  const view = new DataView(buffer);
  if (buffer.byteLength < 14) throw new ActivityImportError("Arquivo FIT inválido.");
  const headerSize = view.getUint8(0);
  const sig = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (sig !== ".FIT") throw new ActivityImportError("Arquivo FIT inválido (assinatura não encontrada).");
  const dataSize = view.getUint32(4, true);
  const end = Math.min(headerSize + dataSize, buffer.byteLength);

  const defs = new Map<number, MsgDef>();
  const points: ImportedPoint[] = [];
  let lastTs = 0;
  let sport: number | null = null;
  let session: { distance?: number; timer?: number; elapsed?: number; ascent?: number } = {};
  let pos = headerSize;

  while (pos < end) {
    const h = view.getUint8(pos++);
    let local: number;
    let compressedTs: number | null = null;
    if (h & 0x80) {
      local = (h >> 5) & 0x03;
      const offset = h & 0x1f;
      compressedTs = lastTs + ((offset - (lastTs & 0x1f)) & 0x1f);
    } else if (h & 0x40) {
      // Definição.
      local = h & 0x0f;
      const hasDev = (h & 0x20) !== 0;
      const little = view.getUint8(pos + 1) === 0;
      const global = little ? view.getUint16(pos + 2, true) : view.getUint16(pos + 2, false);
      const n = view.getUint8(pos + 4);
      pos += 5;
      const fields: FieldDef[] = [];
      for (let i = 0; i < n; i++) {
        fields.push({ num: view.getUint8(pos), size: view.getUint8(pos + 1), base: view.getUint8(pos + 2) });
        pos += 3;
      }
      let devSize = 0;
      if (hasDev) {
        const nd = view.getUint8(pos++);
        for (let i = 0; i < nd; i++) {
          devSize += view.getUint8(pos + 1);
          pos += 3;
        }
      }
      defs.set(local, { global, little, fields, devSize });
      continue;
    } else {
      local = h & 0x0f;
    }

    const def = defs.get(local);
    if (!def) throw new ActivityImportError("Arquivo FIT corrompido (mensagem sem definição).");
    const values = new Map<number, number | null>();
    for (const f of def.fields) {
      if (pos + f.size > end) break;
      values.set(f.num, readField(view, pos, f, def.little));
      pos += f.size;
    }
    pos += def.devSize;

    const tsRaw = values.get(253);
    const ts = tsRaw ?? compressedTs;
    if (ts != null) lastTs = ts;

    if (def.global === 20) {
      const lat = values.get(0);
      const lng = values.get(1);
      if (lat != null && lng != null && ts != null) {
        const altRaw = values.get(78) ?? values.get(2);
        points.push({
          lat: lat * SEMICIRCLE,
          lng: lng * SEMICIRCLE,
          ts: FIT_EPOCH_MS + ts * 1000,
          alt: altRaw != null ? altRaw / 5 - 500 : undefined,
        });
      }
    } else if (def.global === 18) {
      const s = values.get(5);
      if (s != null && sport == null) sport = s;
      session = {
        distance: (values.get(9) ?? 0) / 100 + (session.distance ?? 0),
        timer: (values.get(8) ?? 0) / 1000 + (session.timer ?? 0),
        elapsed: (values.get(7) ?? 0) / 1000 + (session.elapsed ?? 0),
        ascent: (values.get(22) ?? 0) + (session.ascent ?? 0),
      };
    } else if (def.global === 12 && sport == null) {
      sport = values.get(0) ?? null;
    }
  }

  return summarizeImport({
    format: "fit",
    name: null,
    activityType: mapSport(sport ?? "outro"),
    points,
    deviceDistance: session.distance,
    deviceMoving: session.timer,
    deviceElapsed: session.elapsed,
    deviceAscent: session.ascent,
  });
}

/** Escolhe o leitor pelo nome/conteúdo do arquivo. */
export function parseActivityFile(fileName: string, data: ArrayBuffer): ImportedActivity {
  const lower = fileName.toLowerCase();
  const bytes = new Uint8Array(data.slice(0, 12));
  const isFit = bytes.length >= 12 && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === ".FIT";
  if (isFit || lower.endsWith(".fit")) return parseFitActivity(data);
  const text = new TextDecoder("utf-8").decode(data);
  if (lower.endsWith(".tcx") || text.includes("<TrainingCenterDatabase")) return parseTcxActivity(text);
  if (lower.endsWith(".gpx") || text.includes("<gpx")) return parseGpxActivity(text);
  throw new ActivityImportError("Formato não suportado. Use um arquivo .FIT, .GPX ou .TCX exportado do relógio.");
}
