// "Sugestões para você" no Início, no estilo do Instagram: cards lado a lado
// com foto, nome, motivo, botão Seguir (envia pedido de amizade) e X para
// dispensar. O estado vem do banco (user_friends): pedido enviado continua
// "Aguardando resposta" ao sair e voltar para a tela.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, UserCheck, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import avatarFallback from "@/assets/avatar-default.svg";
import {
  fetchFriendSuggestions,
  fetchFriends,
  resolveAsset,
  sendFriendRequest,
  type FriendSuggestion,
} from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

const DISMISSED_KEY = "outvitar:dismissed-suggestions:";

function loadDismissed(userId: string | undefined): string[] {
  if (!userId || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(DISMISSED_KEY + userId);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function reasonLabel(reason: FriendSuggestion["reason"]): string {
  if (reason === "friend_of_friend") return "Amigo em comum";
  if (reason === "common_activity") return "Faz a mesma atividade";
  if (reason === "partner") return "Parceiro OutVitar";
  if (reason === "active_user") return "Ativo no OutVitar";
  if (reason === "pending_sent") return "Pedido enviado";
  return "Sugestão para você";
}

export function FriendSuggestionsCarousel() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = useState<string[]>(() => loadDismissed(user?.id));

  const { data: suggestions = [] } = useQuery({
    queryKey: ["friend-suggestions-home", user?.id],
    queryFn: () => fetchFriendSuggestions(20),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  // Mesma key da tela Amigos: aceitar/enviar lá atualiza aqui também.
  const { data: friendRows = [] } = useQuery({
    queryKey: ["friends", user?.id],
    queryFn: fetchFriends,
    enabled: !!user,
  });

  // Estado da relação com cada pessoa, lido do banco.
  const relation = useMemo(() => {
    const map = new Map<string, "pending" | "accepted">();
    for (const r of friendRows) {
      if (r.status !== "pending" && r.status !== "accepted") continue;
      const other = r.requester_id === user?.id ? r.addressee_id : r.requester_id;
      if (r.status === "accepted" || map.get(other) !== "accepted") map.set(other, r.status);
    }
    return map;
  }, [friendRows, user?.id]);

  // Quem já é amigo some da faixa; quem tem pedido pendente fica com o status.
  const visible = useMemo(
    () => suggestions.filter((s) => !dismissed.includes(s.id) && relation.get(s.id) !== "accepted"),
    [suggestions, dismissed, relation],
  );

  const followMut = useMutation({
    mutationFn: (id: string) => sendFriendRequest(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["friends", user?.id] });
      toast.success("Pedido enviado. Aguardando resposta.");
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar o pedido."),
  });

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      if (user) localStorage.setItem(DISMISSED_KEY + user.id, JSON.stringify(next.slice(-200)));
    } catch {
      /* sem armazenamento */
    }
  };

  if (!user || visible.length === 0) return null;

  return (
    <section className="mt-7">
      <div className="flex items-center justify-between px-5">
        <h2 className="font-display text-xl font-semibold">Sugestões para você</h2>
        <Link to="/amigos" className="text-sm font-semibold text-primary">
          Ver tudo
        </Link>
      </div>
      <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
        {visible.map((s) => {
          const rel = relation.get(s.id);
          const sending = followMut.isPending && followMut.variables === s.id;
          const pending = rel === "pending" || sending;
          // Pedido que ELE me mandou: leva para Amigos, onde dá para aceitar.
          const incoming = friendRows.some(
            (r) => r.status === "pending" && r.requester_id === s.id && r.addressee_id === user.id,
          );
          const name = s.full_name || s.username || "Aventureiro";
          return (
            <div
              key={s.id}
              className="relative flex w-40 shrink-0 snap-start flex-col items-center rounded-2xl border border-border bg-card p-3 text-center shadow-card"
            >
              <button
                type="button"
                onClick={() => dismiss(s.id)}
                aria-label="Dispensar sugestão"
                className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
              >
                <X size={15} />
              </button>
              <Link to="/u/$userId" params={{ userId: s.id }} className="flex flex-col items-center">
                <img
                  src={resolveAsset(s.avatar_url, avatarFallback)}
                  alt={name}
                  className="mt-2 h-20 w-20 rounded-full object-cover ring-2 ring-primary/20"
                  width={160}
                  height={160}
                />
                <div className="mt-2 line-clamp-1 text-sm font-semibold">{name}</div>
                <div className="line-clamp-1 text-[11px] text-muted-foreground">{reasonLabel(s.reason)}</div>
              </Link>
              {incoming ? (
                <Link
                  to="/amigos"
                  className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-primary py-2 text-sm font-semibold text-primary-foreground"
                >
                  <UserCheck size={14} /> Responder
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => followMut.mutate(s.id)}
                  className={`mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold ${
                    pending ? "bg-secondary text-foreground/70" : "bg-primary text-sm text-primary-foreground"
                  }`}
                >
                  {pending ? <Clock size={13} /> : <UserPlus size={14} />}
                  {pending ? "Aguardando resposta" : "Seguir"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
