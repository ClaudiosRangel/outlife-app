// Mapa do percurso desenhado a partir da rota gravada. Usado no card da
// comunidade quando a atividade não tem foto nem mapa salvo (em vez de uma foto
// de banco de imagens).
import { useQuery } from "@tanstack/react-query";
import { Route as RouteIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type LngLat = [number, number];

async function fetchRoute(activityId: string): Promise<LngLat[] | null> {
  const { data, error } = await supabase
    .from("user_activities" as never)
    .select("route_geojson")
    .eq("id", activityId)
    .maybeSingle();
  if (error) throw error;
  const geo = (data as { route_geojson?: { coordinates?: LngLat[] } | null } | null)?.route_geojson;
  const coords = geo?.coordinates;
  return Array.isArray(coords) && coords.length >= 2 ? coords : null;
}

/** Reduz para no máximo `max` pontos, mantendo o primeiro e o último. */
function sample(coords: LngLat[], max = 200): LngLat[] {
  if (coords.length <= max) return coords;
  const step = (coords.length - 1) / (max - 1);
  const out: LngLat[] = [];
  for (let i = 0; i < max; i++) out.push(coords[Math.round(i * step)]);
  return out;
}

const W = 640;
const H = 400;
const PAD = 40;

export function buildRoutePath(coords: LngLat[]): { d: string; start: [number, number]; end: [number, number] } {
  const pts = sample(coords);
  const lats = pts.map((p) => p[1]);
  const lngs = pts.map((p) => p[0]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const midLat = (minLat + maxLat) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max((maxLng - minLng) * kx, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  const proj = (p: LngLat): [number, number] => [
    offX + (p[0] - minLng) * kx * scale,
    H - (offY + (p[1] - minLat) * scale),
  ];
  const xy = pts.map(proj);
  const d = xy.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return { d, start: xy[0], end: xy[xy.length - 1] };
}

export function ActivityRouteMap({ activityId, fill = false }: { activityId: string; fill?: boolean }) {
  const { data: coords, isLoading } = useQuery({
    queryKey: ["activity-route", activityId],
    queryFn: () => fetchRoute(activityId),
    staleTime: 10 * 60_000,
  });

  const frame = `relative w-full overflow-hidden bg-[#e8efe3]${fill ? " h-full" : ""}`;
  // fill: ocupa o espaço do pai (ex.: quadrado da grade do perfil).
  const ratio = fill ? undefined : { aspectRatio: `${W} / ${H}` };
  if (isLoading) return <div className={frame} style={ratio} />;
  if (!coords) {
    return (
      <div className={`${frame} grid place-items-center text-muted-foreground`} style={ratio}>
        <RouteIcon size={32} />
      </div>
    );
  }
  const { d, start, end } = buildRoutePath(coords);
  return (
    <div className={frame} style={ratio}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={fill ? "xMidYMid slice" : undefined} className="h-full w-full" role="img" aria-label="Mapa do percurso">
        <defs>
          <pattern id={`g-${activityId}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="#c9d6c0" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="#e8efe3" />
        <rect width={W} height={H} fill={`url(#g-${activityId})`} />
        <path d={d} fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#f97316" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={start[0]} cy={start[1]} r="9" fill="#16a34a" stroke="#fff" strokeWidth="3" />
        <circle cx={end[0]} cy={end[1]} r="9" fill="#dc2626" stroke="#fff" strokeWidth="3" />
      </svg>
    </div>
  );
}
