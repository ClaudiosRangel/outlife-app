// Foto de rua (Mapillary) perto de um ponto, para ver ruas, placas e
// sinalização no replay 3D. Só funciona com a chave pública do Mapillary
// (VITE_MAPILLARY_TOKEN, gratuita). Sem chave, o recurso fica escondido.
// A cobertura depende de colaboradores: cidades têm bastante; trilhas, pouco.

export function getMapillaryToken(): string | null {
  const raw = (import.meta.env.VITE_MAPILLARY_TOKEN as string | undefined) ?? "";
  const t = raw.trim();
  return t.length > 0 ? t : null;
}

export type StreetPhoto = { id: string; url: string; compass: number | null; capturedAt: number | null };

/** Monta a URL da consulta (pura, testável). */
export function buildMapillaryUrl(lat: number, lng: number, token: string, radiusM = 60): string {
  const q = new URLSearchParams({
    access_token: token,
    fields: "id,thumb_1024_url,compass_angle,captured_at",
    closeto: `${lng},${lat}`,
    radius: String(Math.max(10, Math.min(200, Math.round(radiusM)))),
    limit: "1",
  });
  return `https://graph.mapillary.com/images?${q.toString()}`;
}

/** Interpreta a resposta; devolve null se não houver foto utilizável. */
export function parseMapillaryResponse(json: unknown): StreetPhoto | null {
  const data = (json as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const item = data[0] as { id?: string; thumb_1024_url?: string; compass_angle?: number; captured_at?: number };
  if (!item?.id || typeof item.thumb_1024_url !== "string" || !item.thumb_1024_url.startsWith("https://")) return null;
  return {
    id: String(item.id),
    url: item.thumb_1024_url,
    compass: typeof item.compass_angle === "number" ? item.compass_angle : null,
    capturedAt: typeof item.captured_at === "number" ? item.captured_at : null,
  };
}

export async function fetchStreetPhoto(lat: number, lng: number, radiusM = 60): Promise<StreetPhoto | null> {
  const token = getMapillaryToken();
  if (!token) return null;
  const res = await fetch(buildMapillaryUrl(lat, lng, token, radiusM));
  if (!res.ok) return null;
  return parseMapillaryResponse(await res.json());
}
