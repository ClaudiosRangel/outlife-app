import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  ActivityImportError,
  mapSport,
  parseActivityFile,
  parseFitActivity,
  parseGpxActivity,
  parseTcxActivity,
} from "./activity-file-import";

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const FIT_EPOCH = Date.UTC(1989, 11, 31) / 1000;

/** Gera um FIT mínimo: definição + N records (ts/lat/lng/alt) + session. */
function buildFit(points: { lat: number; lng: number; t: number; alt: number }[], session?: { dist: number; timer: number; elapsed: number; ascent: number; sport: number }) {
  const bytes: number[] = [];
  const u8 = (v: number) => bytes.push(v & 0xff);
  const u16 = (v: number) => { u8(v); u8(v >> 8); };
  const u32 = (v: number) => { u16(v & 0xffff); u16((v >>> 16) & 0xffff); };
  // Definição local 0 = record (20): 253 ts u32, 0 lat s32, 1 lng s32, 2 alt u16
  u8(0x40); u8(0); u8(0); u16(20); u8(4);
  u8(253); u8(4); u8(0x86);
  u8(0); u8(4); u8(0x85);
  u8(1); u8(4); u8(0x85);
  u8(2); u8(2); u8(0x84);
  for (const p of points) {
    u8(0x00);
    u32(Math.round(p.t / 1000 - FIT_EPOCH));
    u32(Math.round((p.lat / 180) * 2 ** 31) | 0);
    u32(Math.round((p.lng / 180) * 2 ** 31) | 0);
    u16(Math.round((p.alt + 500) * 5));
  }
  if (session) {
    // Definição local 1 = session (18): 5 sport, 7 elapsed, 8 timer, 9 dist, 22 ascent
    u8(0x41); u8(0); u8(0); u16(18); u8(5);
    u8(5); u8(1); u8(0x00);
    u8(7); u8(4); u8(0x86);
    u8(8); u8(4); u8(0x86);
    u8(9); u8(4); u8(0x86);
    u8(22); u8(2); u8(0x84);
    u8(0x01);
    u8(session.sport);
    u32(session.elapsed * 1000);
    u32(session.timer * 1000);
    u32(session.dist * 100);
    u16(session.ascent);
  }
  const header = [14, 0x20, 0, 0, 0, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0];
  const size = bytes.length;
  header[4] = size & 0xff; header[5] = (size >> 8) & 0xff; header[6] = (size >> 16) & 0xff; header[7] = (size >> 24) & 0xff;
  return new Uint8Array([...header, ...bytes, 0, 0]).buffer;
}

const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const track = Array.from({ length: 11 }, (_, i) => ({ lat: -22.0 + i * 0.001, lng: -43.0, t: T0 + i * 60_000, alt: 800 + i * 3 }));

describe("FIT (COROS/Garmin)", () => {
  it("lê o trajeto e usa os totais do relógio", () => {
    const a = parseFitActivity(buildFit(track, { dist: 1112, timer: 540, elapsed: 600, ascent: 30, sport: 1 }));
    expect(a.format).toBe("fit");
    expect(a.points).toHaveLength(11);
    expect(a.points[0].lat).toBeCloseTo(-22.0, 5);
    expect(a.points[0].alt).toBeCloseTo(800, 0);
    expect(a.startTime).toBe(T0);
    expect(a.distanceMeters).toBe(1112);
    expect(a.movingSeconds).toBe(540);
    expect(a.elapsedSeconds).toBe(600);
    expect(a.elevationGain).toBe(30);
    expect(a.activityType).toBe("corrida");
  });
  it("sem session calcula pelos pontos", () => {
    const a = parseFitActivity(buildFit(track));
    expect(a.elapsedSeconds).toBe(600);
    expect(a.distanceMeters).toBeGreaterThan(1050);
    expect(a.distanceMeters).toBeLessThan(1150);
  });
  it("arquivo que não é FIT dá erro claro", () => {
    expect(() => parseFitActivity(enc("qualquer coisa que não é fit"))).toThrow(ActivityImportError);
  });
});

describe("GPX e TCX", () => {
  const gpx = `<?xml version="1.0"?><gpx><trk><name>Pedal de domingo</name><type>cycling</type><trkseg>
${track.map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}"><ele>${p.alt}</ele><time>${new Date(p.t).toISOString()}</time></trkpt>`).join("\n")}
</trkseg></trk></gpx>`;
  it("GPX com horário vira atividade", () => {
    const a = parseGpxActivity(gpx);
    expect(a.name).toBe("Pedal de domingo");
    expect(a.activityType).toBe("pedalada");
    expect(a.elapsedSeconds).toBe(600);
    expect(a.movingSeconds).toBe(600);
  });
  it("GPX sem horário (rota) é recusado", () => {
    expect(() => parseGpxActivity(`<gpx><trk><trkseg><trkpt lat="1" lon="1"></trkpt><trkpt lat="1.1" lon="1"></trkpt></trkseg></trk></gpx>`)).toThrow(/horário/);
  });
  it("TCX usa distância e tempo das voltas", () => {
    const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap StartTime="x"><TotalTimeSeconds>580</TotalTimeSeconds><DistanceMeters>1100</DistanceMeters><Track>
${track.map((p) => `<Trackpoint><Time>${new Date(p.t).toISOString()}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lng}</LongitudeDegrees></Position><AltitudeMeters>${p.alt}</AltitudeMeters></Trackpoint>`).join("")}
</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
    const a = parseActivityFile("treino.tcx", enc(tcx));
    expect(a.format).toBe("tcx");
    expect(a.activityType).toBe("corrida");
    expect(a.distanceMeters).toBe(1100);
    expect(a.movingSeconds).toBe(580);
  });
  it("detecta FIT pelo conteúdo mesmo sem extensão", () => {
    expect(parseActivityFile("arquivo", buildFit(track)).format).toBe("fit");
  });
});

describe("invariantes", () => {
  it("tempo em movimento nunca passa do tempo total", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 600 }), { minLength: 2, maxLength: 30 }), (gaps) => {
        let t = T0;
        const pts = gaps.map((g, i) => ({ lat: -22 + i * 0.0005, lng: -43, t: (t += g * 1000), alt: 0 }));
        const a = parseFitActivity(buildFit(pts));
        expect(a.movingSeconds).toBeLessThanOrEqual(a.elapsedSeconds);
        expect(a.movingSeconds).toBeGreaterThan(0);
      }),
    );
  });
  it("mapSport", () => {
    expect(mapSport(2)).toBe("pedalada");
    expect(mapSport("Hiking")).toBe("trilha");
    expect(mapSport("yoga")).toBe("outro");
  });
});
