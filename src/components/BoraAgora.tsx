// "Bora agora?" — botão flutuante + folha de criação + cartões dos sinais
// ativos (meus e dos amigos), com "Eu vou!", "Hoje não", "Conversar" e
// "Encerrar". Backend em src/lib/bora-agora.ts.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { resolveAsset } from "@/lib/api";
import {
  BORA_MODALIDADES,
  BORA_QUERY_KEY,
  boraModalidade,
  boraQuando,
  createActivityCall,
  endActivityCall,
  fetchActiveFriendCalls,
  respondActivityCall,
  type BoraCall,
} from "@/lib/bora-agora";

/** Sinais ativos (meus + amigos). Atualiza a cada 30s. */
export function useBoraCalls() {
  const { user } = useAuth();
  return useQuery({
    queryKey: BORA_QUERY_KEY,
    queryFn: fetchActiveFriendCalls,
    enabled: !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    // Migration ainda não aplicada: não quebra a tela.
    retry: false,
  });
}

const QUANDO = [
  { value: 0, label: "Agora" },
  { value: 30, label: "Em 30 min" },
  { value: 60, label: "Em 1 hora" },
];

export function BoraAgoraSheet({
  open,
  onOpenChange,
  position,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  position: { lat: number; lng: number } | null;
}) {
  const qc = useQueryClient();
  const [modalidade, setModalidade] = useState<string>("pedalada");
  const [quando, setQuando] = useState(0);
  const [lugar, setLugar] = useState("");
  const [recado, setRecado] = useState("");

  const mut = useMutation({
    mutationFn: () =>
      createActivityCall({
        activityType: modalidade,
        startsInMinutes: quando,
        lat: position?.lat ?? null,
        lng: position?.lng ?? null,
        note: recado.trim() || undefined,
        placeName: lugar.trim() || null,
      }),
    onSuccess: () => {
      toast.success("Sinal enviado! Seus amigos da cidade foram avisados.");
      void qc.invalidateQueries({ queryKey: BORA_QUERY_KEY });
      setRecado("");
      setLugar("");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar o sinal."),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[88vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-display">📣 Bora agora?</SheetTitle>
        </SheetHeader>
        <p className="mt-1 text-xs text-muted-foreground">
          Seus amigos da cidade recebem um aviso. O convite vale por 2 horas.
        </p>

        <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">O quê</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {BORA_MODALIDADES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setModalidade(m.value)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                modalidade === m.value ? "border-[#f97316] bg-[#f97316] text-white" : "border-border bg-card"
              }`}
            >
              {m.emoji} {m.label}
            </button>
          ))}
        </div>

        <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quando</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUANDO.map((q) => (
            <button
              key={q.value}
              type="button"
              onClick={() => setQuando(q.value)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                quando === q.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Onde (opcional)</div>
        <Input
          className="mt-2"
          value={lugar}
          maxLength={120}
          onChange={(e) => setLugar(e.target.value)}
          placeholder={position ? "Ex.: Parque da cidade (o mapa mostra onde você está)" : "Ex.: Parque da cidade"}
        />

        <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recado (opcional)</div>
        <Input
          className="mt-2"
          value={recado}
          maxLength={140}
          onChange={(e) => setRecado(e.target.value)}
          placeholder="Ex.: Pedal leve de 20 km, saindo da praça"
        />

        <Button
          className="mt-5 w-full bg-[#f97316] text-white hover:bg-[#ea580c]"
          disabled={mut.isPending}
          onClick={() => mut.mutate()}
        >
          {mut.isPending ? "Enviando..." : "Enviar para meus amigos"}
        </Button>
        <p className="mt-2 pb-4 text-center text-[11px] text-muted-foreground">
          Só seus amigos veem o convite. Se você já tiver um sinal ativo, ele é substituído por este.
        </p>
      </SheetContent>
    </Sheet>
  );
}

function Avatar({ url, name, size = 36 }: { url: string | null; name: string; size?: number }) {
  return url ? (
    <img
      src={resolveAsset(url)}
      alt={name}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full object-cover"
    />
  ) : (
    <div
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
    >
      {(name[0] ?? "?").toUpperCase()}
    </div>
  );
}

export function BoraCallCard({ call }: { call: BoraCall }) {
  const qc = useQueryClient();
  const name = call.full_name || call.username || "Um amigo";
  const mod = boraModalidade(call.activity_type);
  const refresh = () => void qc.invalidateQueries({ queryKey: BORA_QUERY_KEY });

  const respond = useMutation({
    mutationFn: (answer: "going" | "not") => respondActivityCall(call.id, answer),
    onSuccess: (_d, answer) => {
      toast.success(answer === "going" ? `${name} vai saber que você topou!` : "Tudo bem, fica pra próxima.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível responder."),
  });
  const end = useMutation({
    mutationFn: () => endActivityCall(call.id),
    onSuccess: () => {
      toast.success("Sinal encerrado.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível encerrar."),
  });

  return (
    <div className="rounded-2xl border-2 border-[#f97316]/40 bg-card p-3 shadow-card">
      <div className="flex items-center gap-3">
        <Avatar url={call.avatar_url} name={name} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            {call.is_mine ? "Você" : name} {call.is_mine ? "chamou" : "quer fazer"} {mod.emoji} {mod.label.toLowerCase()}{" "}
            {boraQuando(call.starts_at)}
          </div>
          {(call.place_name || call.note) && (
            <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
              {call.place_name ? `📍 ${call.place_name}` : ""}
              {call.place_name && call.note ? " · " : ""}
              {call.note ?? ""}
            </div>
          )}
        </div>
        {call.is_mine && (
          <button
            type="button"
            aria-label="Encerrar"
            onClick={() => end.mutate()}
            disabled={end.isPending}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {call.going.length > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <div className="flex -space-x-2">
            {call.going.slice(0, 5).map((g) => (
              <div key={g.id} className="rounded-full ring-2 ring-card">
                <Avatar url={g.avatarUrl} name={g.name ?? "?"} size={24} />
              </div>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {call.going.length === 1
              ? `${call.going[0].name ?? "1 amigo"} vai`
              : `${call.going.length} amigos vão`}
          </span>
        </div>
      )}

      {call.is_mine ? (
        call.going.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {call.going.map((g) => (
              <Link
                key={g.id}
                to="/chat/$userId"
                params={{ userId: g.id }}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
              >
                <MessageCircle size={12} /> {g.name ?? "Conversar"}
              </Link>
            ))}
          </div>
        )
      ) : (
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            className={`flex-1 ${call.my_answer === "going" ? "bg-green-600 text-white hover:bg-green-700" : "bg-[#f97316] text-white hover:bg-[#ea580c]"}`}
            disabled={respond.isPending}
            onClick={() => respond.mutate("going")}
          >
            {call.my_answer === "going" ? "Você vai ✓" : "Eu vou! 🙋"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            disabled={respond.isPending || call.my_answer === "not"}
            onClick={() => respond.mutate("not")}
          >
            {call.my_answer === "not" ? "Hoje não ✓" : "Hoje não"}
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/chat/$userId" params={{ userId: call.user_id }} aria-label="Conversar">
              <MessageCircle size={16} />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

/** Lista de sinais ativos (para o topo do Início e do Explorar). */
export function BoraCallsList({ className = "" }: { className?: string }) {
  const { data: calls = [] } = useBoraCalls();
  if (calls.length === 0) return null;
  return (
    <section className={`px-5 ${className}`}>
      <h2 className="mb-2 font-display text-sm font-semibold">📣 Bora agora?</h2>
      <div className="space-y-2">
        {calls.map((c) => (
          <BoraCallCard key={c.id} call={c} />
        ))}
      </div>
    </section>
  );
}
