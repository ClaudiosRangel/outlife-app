// "Bora agora?" — sinal para os amigos da cidade: "quem topa fazer uma
// atividade agora?". Expira em 2h; um sinal ativo por usuário.
// Backend: supabase/migrations/20261214100000_bora-agora.sql.
import { supabase } from "@/integrations/supabase/client";

export type BoraGoingFriend = { id: string; name: string | null; avatarUrl: string | null };

export type BoraCall = {
  id: string;
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  activity_type: string;
  starts_at: string;
  expires_at: string;
  note: string | null;
  lat: number | null;
  lng: number | null;
  destination_id: string | null;
  place_name: string | null;
  is_mine: boolean;
  my_answer: "going" | "not" | null;
  going: BoraGoingFriend[];
};

export const BORA_MODALIDADES = [
  { value: "pedalada", label: "Pedal", emoji: "🚴" },
  { value: "corrida", label: "Corrida", emoji: "🏃" },
  { value: "caminhada", label: "Caminhada", emoji: "🚶" },
  { value: "trilha", label: "Trilha", emoji: "🥾" },
  { value: "natacao", label: "Natação", emoji: "🏊" },
] as const;

export function boraModalidade(value: string): { label: string; emoji: string } {
  const m = BORA_MODALIDADES.find((x) => x.value === value);
  return m ? { label: m.label, emoji: m.emoji } : { label: value, emoji: "📣" };
}

/** "agora", "em 25 min" ou "às 18:30". */
export function boraQuando(startsAt: string, now: Date = new Date()): string {
  const diffMin = Math.round((new Date(startsAt).getTime() - now.getTime()) / 60000);
  if (diffMin <= 1) return "agora";
  if (diffMin < 60) return `em ${diffMin} min`;
  return `às ${new Date(startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

export const BORA_QUERY_KEY = ["bora-agora-calls"] as const;

export async function fetchActiveFriendCalls(): Promise<BoraCall[]> {
  const { data, error } = await supabase.rpc("list_active_friend_calls" as never);
  if (error) throw error;
  return ((data ?? []) as unknown as BoraCall[]).map((c) => ({
    ...c,
    going: Array.isArray(c.going) ? c.going : [],
  }));
}

export async function createActivityCall(input: {
  activityType: string;
  startsInMinutes: number;
  lat: number | null;
  lng: number | null;
  note?: string;
  destinationId?: string | null;
  placeName?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_activity_call" as never, {
    _activity_type: input.activityType,
    _starts_in_minutes: input.startsInMinutes,
    _lat: input.lat,
    _lng: input.lng,
    _note: input.note ?? null,
    _destination_id: input.destinationId ?? null,
    _place_name: input.placeName ?? null,
  } as never);
  if (error) throw error;
  return String(data);
}

export async function respondActivityCall(callId: string, answer: "going" | "not"): Promise<void> {
  const { error } = await supabase.rpc("respond_activity_call" as never, {
    _call_id: callId,
    _answer: answer,
  } as never);
  if (error) throw error;
}

export async function endActivityCall(callId: string): Promise<void> {
  const { error } = await supabase.rpc("end_activity_call" as never, { _call_id: callId } as never);
  if (error) throw error;
}
