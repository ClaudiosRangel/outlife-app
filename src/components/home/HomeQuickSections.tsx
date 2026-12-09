// Blocos do topo do Início (redesenho aprovado): Começar atividade, Amigos
// agora, Perto de você e Sua semana. O que se usa toda hora fica primeiro.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, MapPin, Play, Trophy, Users } from "lucide-react";
import avatarFallback from "@/assets/avatar-default.svg";
import { supabase } from "@/integrations/supabase/client";
import { fetchLiveActivityFriends, resolveAsset, type Destination, type LiveActivityFriend } from "@/lib/api";
import { getActivityIcon } from "@/lib/activity-icons";
import { getPreferredActivity } from "@/lib/preferred-activity";
import { haversineMeters } from "@/lib/haversine";
import { useDevicePosition } from "@/hooks/use-device-position";
import { useAuth } from "@/hooks/use-auth";
import { fetchFriendsChallenge, fetchMyWeekStreak } from "@/lib/engagement";

const ICON_BY_CODE: Record<string, string> = {
  corrida: "run", caminhada: "walk", trilha: "trail", pedalada: "bike", natacao: "swim",
  remo: "row", escalada: "climb", voo_livre: "flight", surf: "surf", skate: "skate",
};

function useActivityLabel() {
  const { t } = useTranslation();
  return (code: string | null | undefined) =>
    code
      ? t(`activity.activityTypes.${code}`, { defaultValue: code.charAt(0).toUpperCase() + code.slice(1).replace("_", " ") })
      : "";
}

/** Botão grande "Começar atividade" (abre o Gravar). */
export function HomeStartActivityCard() {
  const label = useActivityLabel();
  const preferred = getPreferredActivity();
  const { Icon } = getActivityIcon(preferred ? ICON_BY_CODE[preferred] ?? "activity" : "activity");
  return (
    <section className="mx-5 mt-4">
      <Link
        to="/atividade/rastrear"
        className="flex items-center gap-4 rounded-3xl bg-gradient-forest p-4 text-white shadow-float active:scale-[0.99]"
      >
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--sun,#E8821E)] shadow-lg">
          <Play size={26} fill="currentColor" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-semibold leading-tight">Começar atividade</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-sm text-white/80">
            {preferred ? (
              <>
                <Icon size={14} aria-hidden /> {label(preferred)}
              </>
            ) : (
              "Escolha a modalidade e grave"
            )}
          </span>
        </span>
        <ChevronRight size={22} className="shrink-0 text-white/70" />
      </Link>
    </section>
  );
}

/** Amigos com o app aberto agora (verde = em atividade, vermelho = SOS). */
export function HomeFriendsNow() {
  const { user } = useAuth();
  const label = useActivityLabel();
  const { data: rows = [] } = useQuery<LiveActivityFriend[]>({
    queryKey: ["shared-locations"],
    queryFn: fetchLiveActivityFriends,
    enabled: !!user,
    refetchInterval: 30_000,
  });
  const people = useMemo(
    () =>
      rows
        .filter((r) => r.sos_active || r.is_live || r.is_online)
        .sort((a, b) => Number(!!b.sos_active) - Number(!!a.sos_active) || Number(b.is_live) - Number(a.is_live)),
    [rows],
  );
  if (!user) return null;

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between px-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Users size={17} className="text-primary" /> Amigos agora
        </h2>
        <Link to="/explorar" className="text-sm font-semibold text-primary">Ver mapa</Link>
      </div>
      {people.length === 0 ? (
        <Link
          to="/amigos"
          className="mx-5 mt-2 flex items-center justify-between rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        >
          <span>Nenhum amigo com o app aberto agora.</span>
          <span className="font-semibold text-primary">Encontrar amigos</span>
        </Link>
      ) : (
        <div className="mt-3 flex gap-4 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {people.map((p) => {
            const name = (p.full_name ?? p.username ?? "Aventureiro").split(" ")[0];
            const ring = p.sos_active ? "ring-red-600" : p.is_live ? "ring-green-500" : "ring-border";
            const status = p.sos_active ? "SOS" : p.is_live ? label(p.activity_type) || "Em atividade" : "online";
            return (
              <Link
                key={p.id}
                to="/explorar"
                search={{ amigo: p.id }}
                className="flex w-16 shrink-0 flex-col items-center text-center"
              >
                <span className="relative">
                  <img
                    src={resolveAsset(p.avatar_url, avatarFallback)}
                    alt={name}
                    className={`h-14 w-14 rounded-full object-cover ring-[3px] ring-offset-2 ring-offset-background ${ring} ${p.sos_active ? "animate-pulse" : ""}`}
                  />
                  {(p.is_live || p.sos_active) && (
                    <span className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-background ${p.sos_active ? "bg-red-600" : "bg-green-500"}`} />
                  )}
                </span>
                <span className="mt-1.5 w-full truncate text-xs font-semibold">{name}</span>
                <span className={`w-full truncate text-[11px] ${p.sos_active ? "font-bold text-red-600" : p.is_live ? "text-green-600" : "text-muted-foreground"}`}>
                  {status}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Destinos mais perto da posição atual. */
export function HomeNearby({ destinations }: { destinations: Destination[] }) {
  const pos = useDevicePosition();
  const near = useMemo(() => {
    if (!pos) return [];
    return destinations
      .filter((d) => d.latitude != null && d.longitude != null)
      .map((d) => ({ d, km: haversineMeters(pos, { lat: d.latitude!, lng: d.longitude! }) / 1000 }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 8);
  }, [destinations, pos]);

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between px-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <MapPin size={17} className="text-primary" /> Perto de você
        </h2>
        <Link to="/explorar" className="text-sm font-semibold text-primary">Explorar</Link>
      </div>
      {!pos ? (
        <p className="mx-5 mt-2 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground shadow-card">
          Permita a localização para ver os destinos perto de você.
        </p>
      ) : near.length === 0 ? (
        <p className="mx-5 mt-2 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground shadow-card">
          Ainda não há destinos cadastrados perto de você.
        </p>
      ) : (
        <div className="mt-3 flex gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
          {near.map(({ d, km }) => (
            <Link
              key={d.id}
              to="/destino/$destinationId"
              params={{ destinationId: d.id }}
              className="w-44 shrink-0 overflow-hidden rounded-2xl bg-card shadow-card active:scale-[0.98]"
            >
              <img src={d.img} alt={d.name} loading="lazy" className="h-28 w-full object-cover" />
              <div className="p-2.5">
                <div className="line-clamp-1 text-sm font-semibold">{d.name}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`}
                  {d.difficulty ? ` • ${d.difficulty}` : ""}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Início da semana (segunda 00:00, hora local). */
function startOfWeek(now = new Date()): Date {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7; // segunda = 0
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Resumo da semana: atividades e distância; toque abre o Ranking. */
export function HomeWeek() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["home-week", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_activities" as never)
        .select("distance_meters")
        .eq("user_id", user!.id)
        .eq("status", "completed")
        .gte("start_time", startOfWeek().toISOString());
      if (error) throw error;
      const rows = (data ?? []) as { distance_meters: number | null }[];
      return { count: rows.length, km: rows.reduce((s, r) => s + Number(r.distance_meters ?? 0), 0) / 1000 };
    },
  });
  const { data: streak } = useQuery({
    queryKey: ["my-week-streak"],
    queryFn: fetchMyWeekStreak,
    enabled: !!user,
  });
  if (!user) return null;
  const count = data?.count ?? 0;
  const km = data?.km ?? 0;
  return (
    <section className="mx-5 mt-6">
      <Link to="/ranking" className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card active:scale-[0.99]">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Trophy size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] uppercase tracking-widest text-muted-foreground">Sua semana</span>
          <span className="block text-sm font-semibold">
            {count === 0
              ? "Nenhuma atividade ainda. Bora começar?"
              : `${count} ${count === 1 ? "atividade" : "atividades"} • ${km.toFixed(1).replace(".", ",")} km`}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-primary">Ranking</span>
      </Link>
      {streak && streak.weeks > 0 && (
        <div
          className={`mt-2 flex items-center gap-2 rounded-2xl px-4 py-3 text-sm ${
            streak.at_risk ? "bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300" : "bg-orange-50 text-orange-800 dark:bg-orange-950/30 dark:text-orange-300"
          }`}
        >
          <span className="text-xl">🔥</span>
          <span className="min-w-0 flex-1">
            <span className="font-bold">
              {streak.weeks === 1 ? "1 semana ativa" : `${streak.weeks} semanas seguidas`}
            </span>
            {streak.at_risk && (
              <span className="block text-xs">Faça 1 atividade até domingo para não perder sua sequência.</span>
            )}
          </span>
        </div>
      )}
    </section>
  );
}

/** Desafio da semana entre amigos: placar de km (segunda a domingo). */
export function HomeFriendsChallenge() {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const { data: rows = [] } = useQuery({
    queryKey: ["friends-challenge", 0, user?.id],
    queryFn: () => fetchFriendsChallenge(0),
    enabled: !!user,
    refetchInterval: 60_000,
  });
  const { data: lastWeek = [] } = useQuery({
    queryKey: ["friends-challenge", -1, user?.id],
    queryFn: () => fetchFriendsChallenge(-1),
    enabled: !!user,
    staleTime: 60 * 60_000,
  });
  if (!user || rows.length < 2) return null; // precisa de pelo menos 1 amigo

  const me = rows.find((r) => r.is_me);
  const leader = rows[0];
  const champion = lastWeek[0] && lastWeek[0].km > 0 ? lastWeek[0] : null;
  const shown = expanded ? rows : rows.slice(0, 5);
  const medal = (p: number) => (p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : `${p}º`);
  const firstName = (n: string | null, u: string | null) => (n ?? u ?? "Aventureiro").split(" ")[0];
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7) - 1;

  let headline = "Ninguém pontuou ainda. Saia na frente!";
  if (me && leader && leader.km > 0) {
    if (me.place === 1) headline = "Você está em 1º lugar! 🎉";
    else {
      const diff = Math.max(0, leader.km - me.km);
      headline = `Você está em ${me.place}º. Faltam ${diff.toFixed(1).replace(".", ",")} km para o 1º lugar.`;
    }
  }

  return (
    <section className="mx-5 mt-6 rounded-3xl bg-card p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">⚔️ Desafio da semana</h2>
        <span className="text-xs text-muted-foreground">
          {daysLeft <= 0 ? "termina hoje" : `termina em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`}
        </span>
      </div>
      <p className="mt-1 text-sm font-medium">{headline}</p>
      <ol className="mt-3 space-y-1.5">
        {shown.map((r) => (
          <li
            key={r.user_id}
            className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${r.is_me ? "bg-primary/10" : ""}`}
          >
            <span className="w-7 text-center text-sm font-bold">{medal(r.place)}</span>
            <img src={resolveAsset(r.avatar_url, avatarFallback)} alt="" className="h-8 w-8 rounded-full object-cover" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              {r.is_me ? "Você" : firstName(r.full_name, r.username)}
            </span>
            <span className="text-sm font-bold tabular-nums">{r.km.toFixed(1).replace(".", ",")} km</span>
          </li>
        ))}
      </ol>
      {rows.length > 5 && (
        <button type="button" onClick={() => setExpanded(!expanded)} className="mt-2 w-full text-center text-sm font-semibold text-primary">
          {expanded ? "Ver menos" : `Ver todos (${rows.length})`}
        </button>
      )}
      {champion && (
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          🏆 Campeão da semana passada:{" "}
          <span className="font-semibold text-foreground">
            {champion.is_me ? "você" : firstName(champion.full_name, champion.username)}
          </span>{" "}
          ({champion.km.toFixed(1).replace(".", ",")} km)
        </p>
      )}
    </section>
  );
}
