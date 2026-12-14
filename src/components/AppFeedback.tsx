// Opinião do app em 2 passos (padrão de mercado):
//  1) Termômetro de satisfação com 5 carinhas (CSAT).
//  2) "Recomendaria a um amigo?" de 0 a 10 (NPS) + o que mais gostou +
//     sugestão do que melhorar (pergunta muda conforme a nota).
// <AppFeedbackSheet> é usado pelo menu do Perfil; <FeedbackPrompt> abre
// sozinho UMA vez: depois da 1ª atividade ou a partir do 2º acesso.
import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useActivityTracker } from "@/hooks/use-activity-tracker";
import { supabase } from "@/integrations/supabase/client";
import { submitUserFeedback } from "@/lib/api";
import { CSAT_OPTIONS, LIKED_OPTIONS, shouldPromptFeedback, suggestionPrompt } from "@/lib/app-feedback";

const PROMPTED_KEY = "outvitar:feedback-prompted:";
const OPENS_KEY = "outvitar:app-opens:";
const SESSION_KEY = "outvitar:app-open-counted";

function readNumber(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? "0") || 0;
  } catch {
    return 0;
  }
}

export function markFeedbackPrompted(userId: string) {
  try {
    localStorage.setItem(PROMPTED_KEY + userId, new Date().toISOString());
  } catch {
    /* sem storage */
  }
}

export function AppFeedbackSheet({
  open,
  onOpenChange,
  source,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  source: "prompt" | "manual";
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [csat, setCsat] = useState<number | null>(null);
  const [nps, setNps] = useState<number | null>(null);
  const [liked, setLiked] = useState<string[]>([]);
  const [suggestion, setSuggestion] = useState("");

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setCsat(null);
    setNps(null);
    setLiked([]);
    setSuggestion("");
  }, [open]);

  const mut = useMutation({
    mutationFn: () =>
      submitUserFeedback({ rating: csat, nps, liked, suggestion, source }),
    onSuccess: () => {
      if (user) markFeedbackPrompted(user.id);
      setStep(3);
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar. Tente de novo."),
  });

  const close = (v: boolean) => {
    if (!v && user && source === "prompt") markFeedbackPrompted(user.id);
    onOpenChange(v);
  };

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[92vh] overflow-y-auto">
        {step === 1 && (
          <>
            <SheetHeader>
              <SheetTitle className="font-display text-center">O que você está achando do OutVitar?</SheetTitle>
            </SheetHeader>
            <p className="mt-1 text-center text-sm text-muted-foreground">
              Leva 30 segundos e ajuda muito a deixar o app do seu jeito 💚
            </p>
            <div className="mt-6 flex justify-between gap-1">
              {CSAT_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    setCsat(o.value);
                    setStep(2);
                  }}
                  className={`flex flex-1 flex-col items-center gap-1 rounded-2xl py-3 transition-transform active:scale-95 ${
                    csat === o.value ? "bg-primary/15 ring-2 ring-primary" : "bg-muted/60"
                  }`}
                >
                  <span className="text-3xl leading-none">{o.emoji}</span>
                  <span className="text-[10px] font-medium leading-tight text-muted-foreground">{o.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => close(false)}
              className="mt-5 w-full pb-4 text-center text-xs font-medium text-muted-foreground"
            >
              Agora não
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <SheetHeader>
              <SheetTitle className="font-display">
                {CSAT_OPTIONS.find((o) => o.value === csat)?.emoji} Valeu! Só mais um pouquinho
              </SheetTitle>
            </SheetHeader>

            <div className="mt-4 text-sm font-semibold">De 0 a 10, quanto você recomendaria o app a um amigo?</div>
            <div className="mt-2 grid grid-cols-11 gap-1">
              {Array.from({ length: 11 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setNps(n)}
                  className={`aspect-square rounded-lg text-xs font-bold ${
                    nps === n
                      ? n >= 9
                        ? "bg-green-600 text-white"
                        : n >= 7
                          ? "bg-amber-500 text-white"
                          : "bg-red-500 text-white"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
              <span>Nada provável</span>
              <span>Com certeza</span>
            </div>

            <div className="mt-5 text-sm font-semibold">O que você mais gostou? (opcional)</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {LIKED_OPTIONS.map((l) => {
                const on = liked.includes(l);
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLiked((xs) => (on ? xs.filter((x) => x !== l) : [...xs, l]))}
                    className={`rounded-full border px-3 py-1.5 text-xs ${
                      on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
                    }`}
                  >
                    {l}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 text-sm font-semibold">{suggestionPrompt(csat)}</div>
            <Textarea
              className="mt-2"
              rows={3}
              maxLength={1000}
              value={suggestion}
              onChange={(e) => setSuggestion(e.target.value)}
              placeholder="Sua sugestão, ideia ou algo que não funcionou bem..."
            />

            <button
              type="button"
              onClick={() => mut.mutate()}
              disabled={mut.isPending}
              className="mt-5 w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-card disabled:opacity-60"
            >
              {mut.isPending ? "Enviando..." : "Enviar opinião"}
            </button>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="mt-2 w-full pb-4 text-center text-xs font-medium text-muted-foreground"
            >
              Voltar
            </button>
          </>
        )}

        {step === 3 && (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="text-5xl">🙌</div>
            <div className="mt-3 font-display text-xl font-semibold">Muito obrigado!</div>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Sua opinião chegou para a equipe. É assim que o OutVitar fica cada vez melhor.
            </p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="mt-6 w-full rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground"
            >
              Fechar
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Pergunta automática: uma vez, depois da 1ª atividade ou no 2º acesso. */
export function FeedbackPrompt() {
  const { user } = useAuth();
  const tracker = useActivityTracker();
  const pathname = useLocation().pathname;
  const [open, setOpen] = useState(false);
  const [appOpens, setAppOpens] = useState(0);
  const [completed, setCompleted] = useState<number | null>(null);

  // Conta 1 acesso por sessão do app (abrir de novo = novo acesso).
  useEffect(() => {
    if (!user) return;
    const key = OPENS_KEY + user.id;
    try {
      if (!sessionStorage.getItem(SESSION_KEY)) {
        sessionStorage.setItem(SESSION_KEY, "1");
        localStorage.setItem(key, String(readNumber(key) + 1));
      }
    } catch {
      /* sem storage */
    }
    setAppOpens(readNumber(key));
  }, [user]);

  // Atividades concluídas (recontado ao trocar de tela: pega a 1ª atividade).
  useEffect(() => {
    if (!user || completed != null && completed >= 1) return;
    let cancelled = false;
    void supabase
      .from("user_activities" as never)
      .select("id", { count: "exact", head: true })
      .eq("user_id" as never, user.id as never)
      .eq("status" as never, "completed" as never)
      .then(({ count }) => {
        if (!cancelled) setCompleted(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [user, pathname, completed]);

  useEffect(() => {
    if (!user || open || completed == null) return;
    let alreadyPrompted = false;
    try {
      alreadyPrompted = !!localStorage.getItem(PROMPTED_KEY + user.id);
    } catch {
      alreadyPrompted = true;
    }
    const recording = tracker.status === "tracking" || tracker.status === "paused" || tracker.status === "saving";
    if (!shouldPromptFeedback({ alreadyPrompted, appOpens, completedActivities: completed, recording, pathname })) return;
    // Espera o usuário "chegar" na tela antes de perguntar.
    const id = setTimeout(() => {
      // Outra janela aberta (termos, completar perfil...): tenta na próxima tela.
      if (typeof document !== "undefined" && document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      markFeedbackPrompted(user.id);
      setOpen(true);
    }, 6000);
    return () => clearTimeout(id);
  }, [user, open, completed, appOpens, pathname, tracker.status]);

  if (!user) return null;
  return <AppFeedbackSheet open={open} onOpenChange={setOpen} source="prompt" />;
}
