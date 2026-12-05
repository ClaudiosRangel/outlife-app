// Engajamento: sequência de semanas ativas, recordes pessoais, reações nas
// publicações e desafio semanal entre amigos (RPCs da migração
// 20261129100000_engajamento.sql).
import { supabase } from "@/integrations/supabase/client";

/** Fuso do aparelho (ex.: "Europe/Lisbon"); o servidor valida e cai em Brasília se inválido. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

export type WeekStreak = { weeks: number; this_week: number; at_risk: boolean };

export async function fetchMyWeekStreak(): Promise<WeekStreak> {
  const { data, error } = await supabase.rpc("my_week_streak" as never, { _tz: deviceTimeZone() } as never);
  if (error) throw error;
  const d = (data ?? {}) as Partial<WeekStreak>;
  return { weeks: Number(d.weeks ?? 0), this_week: Number(d.this_week ?? 0), at_risk: !!d.at_risk };
}

export type PersonalRecords = {
  first_of_type?: boolean;
  previous_count?: number;
  longest_distance?: boolean;
  biggest_climb?: boolean;
  longest_time?: boolean;
  fastest?: boolean;
};

export async function fetchActivityPersonalRecords(activityId: string): Promise<PersonalRecords> {
  const { data, error } = await supabase.rpc("activity_personal_records" as never, { _activity_id: activityId } as never);
  if (error) throw error;
  return (data ?? {}) as PersonalRecords;
}

/** Textos dos recordes conquistados nesta atividade (para a comemoração). */
export function recordBadges(r: PersonalRecords | undefined, activityName: string): string[] {
  if (!r) return [];
  if (r.first_of_type) {
    return [activityName ? `Primeira vez: ${activityName} no OutVitar!` : "Sua primeira atividade no OutVitar!"];
  }
  const out: string[] = [];
  if (r.longest_distance) out.push("Maior distância");
  if (r.biggest_climb) out.push("Maior subida");
  if (r.fastest) out.push("Mais rápida");
  if (r.longest_time) out.push("Mais tempo em movimento");
  return out;
}

// ---------- Reações ----------
export const REACTIONS = [
  { key: "fire", emoji: "🔥", label: "Fogo" },
  { key: "strong", emoji: "💪", label: "Força" },
  { key: "clap", emoji: "👏", label: "Palmas" },
  { key: "mountain", emoji: "⛰️", label: "Montanha" },
] as const;
export type ReactionKey = (typeof REACTIONS)[number]["key"];
export type ReactionSummary = Partial<Record<ReactionKey, { total: number; mine: boolean }>>;

export async function fetchReactionSummary(postIds: string[]): Promise<Record<string, ReactionSummary>> {
  const map: Record<string, ReactionSummary> = {};
  if (postIds.length === 0) return map;
  const { data, error } = await supabase.rpc("post_reaction_summary" as never, { _post_ids: postIds } as never);
  if (error) throw error;
  for (const row of (data ?? []) as { post_id: string; emoji: ReactionKey; total: number; mine: boolean }[]) {
    (map[row.post_id] ??= {})[row.emoji] = { total: Number(row.total), mine: !!row.mine };
  }
  return map;
}

export async function toggleReaction(postId: string, emoji: ReactionKey, on: boolean): Promise<void> {
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("Não autenticado");
  if (on) {
    const { error } = await supabase
      .from("post_reactions" as never)
      .insert({ post_id: postId, user_id: uid, emoji } as never);
    if (error && (error as { code?: string }).code !== "23505") throw error;
  } else {
    const { error } = await supabase
      .from("post_reactions" as never)
      .delete()
      .eq("post_id", postId)
      .eq("user_id", uid)
      .eq("emoji", emoji);
    if (error) throw error;
  }
}

// ---------- Desafio da semana entre amigos ----------
export type ChallengeRow = {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  km: number;
  activities: number;
  place: number;
  is_me: boolean;
};

export async function fetchFriendsChallenge(weekOffset = 0): Promise<ChallengeRow[]> {
  const { data, error } = await supabase.rpc("friends_week_challenge" as never, { _week_offset: weekOffset, _tz: deviceTimeZone() } as never);
  if (error) throw error;
  return ((data ?? []) as ChallengeRow[]).map((r) => ({ ...r, km: Number(r.km), place: Number(r.place) }));
}
