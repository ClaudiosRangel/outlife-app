// "Sugestões para você" no Início, no estilo do Instagram: cards lado a lado
// com foto, nome, motivo, botão Seguir (envia solicitação de amizade) e X para
// dispensar. Dispensados ficam guardados no aparelho e não voltam.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import avatarFallback from "@/assets/avatar-default.svg";
import { fetchFriendSuggestions, resolveAsset, sendFriendRequest, type FriendSuggestion } from "@/lib/api";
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
  return "Sugestão para você";
}

export function FriendSuggestionsCarousel() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = useState<string[]>(() => loadDismissed(user?.id));
  const [sent, setSent] = useState<string[]>([]);

  const { data: suggestions = [] } = useQuery({
    queryKey: ["friend-suggestions-home", user?.id],
    queryFn: () => fetchFriendSuggestions(20),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  const visible = useMemo(
    () => suggestions.filter((s) => !dismissed.includes(s.id)),
    [suggestions, dismissed],
  );

  const followMut = useMutation({
    mutationFn: (id: string) => sendFriendRequest(id),
    onSuccess: (_d, id) => {
      setSent((prev) => [...prev, id]);
      void qc.invalidateQueries({ queryKey: ["friend-suggestions"] });
      toast.success("Solicitação de amizade enviada.");
    },
    onError: (e: Error) => toast.error(e.message),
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
          const done = sent.includes(s.id);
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
              <button
                type="button"
                disabled={done || followMut.isPending}
                onClick={() => followMut.mutate(s.id)}
                className={`mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl py-2 text-sm font-semibold ${
                  done ? "bg-secondary text-foreground/70" : "bg-primary text-primary-foreground"
                }`}
              >
                {done ? <Check size={14} /> : <UserPlus size={14} />}
                {done ? "Solicitado" : "Seguir"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
