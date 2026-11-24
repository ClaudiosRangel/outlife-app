/**
 * Ponto 4 — Chat privado 1:1 com um usuário (mesmo sem ser amigo).
 * Histórico + envio de mensagens. Marca as recebidas como lidas ao abrir.
 * Mensagem própria ainda NÃO lida pode ser editada ou excluída (toque nela).
 * Atualização por polling leve (a base é Supabase; realtime opcional futuro).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send, Loader2, Pencil, Trash2, X, Check, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { StatusBar } from "@/components/StatusBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import {
  fetchPublicProfile,
  fetchMessagesWith,
  sendDirectMessage,
  markMessagesRead,
  editDirectMessage,
  deleteDirectMessage,
  resolveAsset,
} from "@/lib/api";
import avatarFallback from "@/assets/avatar-default.svg";

export const Route = createFileRoute("/chat/$userId")({
  component: ChatPage,
  head: () => ({
    meta: [
      { title: "Conversa — OutVitar" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function ChatPage() {
  const { userId } = Route.useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  // Mensagem própria selecionada (mostra Editar/Excluir) e a que está em edição.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: other } = useQuery({
    queryKey: ["public-profile", userId],
    queryFn: () => fetchPublicProfile(userId),
  });

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", userId],
    queryFn: () => fetchMessagesWith(userId),
    enabled: !!user,
    refetchInterval: 5000,
  });

  // Marca as recebidas como lidas ao abrir/atualizar.
  useEffect(() => {
    if (user)
      void markMessagesRead(userId).then(() => {
        qc.invalidateQueries({ queryKey: ["conversations"] });
        qc.invalidateQueries({ queryKey: ["unread-messages-count"] });
      });
  }, [userId, user, messages.length, qc]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Se a mensagem selecionada foi lida pelo outro (ou sumiu), fecha as ações.
  useEffect(() => {
    if (!selectedId && !editingId) return;
    const id = editingId ?? selectedId;
    const m = messages.find((x) => x.id === id);
    if (!m || m.read_at) {
      if (editingId) {
        toast.info("A mensagem já foi lida e não pode mais ser alterada.");
        setEditingId(null);
        setText("");
      }
      setSelectedId(null);
    }
  }, [messages, selectedId, editingId]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["messages", userId] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };

  const sendMut = useMutation({
    mutationFn: (t: string) => sendDirectMessage(userId, t),
    onSuccess: () => {
      setText("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const editMut = useMutation({
    mutationFn: (v: { id: string; text: string }) => editDirectMessage(v.id, v.text),
    onSuccess: () => {
      setEditingId(null);
      setText("");
      refresh();
      toast.success("Mensagem alterada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteDirectMessage(id),
    onSuccess: () => {
      setSelectedId(null);
      refresh();
      toast.success("Mensagem excluída.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSend = () => {
    const t = text.trim();
    if (!t) return;
    if (editingId) editMut.mutate({ id: editingId, text: t });
    else sendMut.mutate(t);
  };

  const startEdit = (id: string, current: string) => {
    setEditingId(id);
    setSelectedId(null);
    setText(current);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setText("");
  };

  const busy = sendMut.isPending || editMut.isPending;

  return (
    <div className="flex h-screen flex-col">
      <div className="bg-gradient-forest px-5 pb-3 text-white">
        <StatusBar light />
        <div className="flex items-center gap-3 pt-2">
          <Link to="/mensagens" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 backdrop-blur-md">
            <ArrowLeft size={16} />
          </Link>
          <Link to="/u/$userId" params={{ userId }} className="flex min-w-0 items-center gap-3">
            <img src={resolveAsset(other?.avatar_url, avatarFallback)} alt="" className="h-9 w-9 rounded-full object-cover" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{other?.full_name ?? "Aventureiro"}</div>
              {other?.username && <div className="truncate text-[11px] text-white/70">@{other.username}</div>}
            </div>
          </Link>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto bg-background px-4 py-4" onClick={() => setSelectedId(null)}>
        {messages.length === 0 ? (
          <div className="mt-8 text-center text-xs text-muted-foreground">
            Nenhuma mensagem ainda. Diga olá! 👋
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === user?.id;
            const editable = mine && !m.read_at;
            const selected = selectedId === m.id;
            const editing = editingId === m.id;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!mine) return;
                    if (!editable) {
                      toast.info("Mensagem já lida: não dá mais para alterar ou excluir.");
                      return;
                    }
                    setSelectedId(selected ? null : m.id);
                  }}
                  className={`max-w-[75%] rounded-2xl px-3 py-2 text-left text-sm ${
                    mine ? "bg-primary text-primary-foreground" : "bg-card shadow-card"
                  } ${selected || editing ? "ring-2 ring-offset-2 ring-primary" : ""}`}
                >
                  <span className="whitespace-pre-wrap break-words">{m.text}</span>
                  {mine && (
                    <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-80">
                      {m.edited_at && <span>editada</span>}
                      {m.read_at ? <CheckCheck size={12} /> : <Check size={12} />}
                      <span>{m.read_at ? "lida" : "enviada"}</span>
                    </span>
                  )}
                </button>
                {selected && (
                  <div className="mt-1 flex gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => startEdit(m.id, m.text)}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold"
                    >
                      <Pencil size={12} /> Editar
                    </button>
                    <button
                      type="button"
                      disabled={deleteMut.isPending}
                      onClick={() => {
                        if (window.confirm("Excluir esta mensagem?")) deleteMut.mutate(m.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-card px-3 py-1 text-xs font-semibold text-red-600 disabled:opacity-60"
                    >
                      <Trash2 size={12} /> Excluir
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {editingId && (
        <div className="flex items-center justify-between border-t border-border bg-secondary px-3 py-1.5 text-xs">
          <span className="flex items-center gap-1 font-medium">
            <Pencil size={12} /> Editando mensagem
          </span>
          <button type="button" onClick={cancelEdit} className="inline-flex items-center gap-1 text-muted-foreground">
            <X size={12} /> Cancelar
          </button>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-border bg-card p-3">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={editingId ? "Altere a mensagem…" : "Escreva uma mensagem…"}
          className="flex-1"
        />
        <Button size="icon" className="shrink-0 rounded-full" onClick={handleSend} disabled={busy}>
          {busy ? (
            <Loader2 size={16} className="animate-spin" />
          ) : editingId ? (
            <Check size={16} />
          ) : (
            <Send size={16} />
          )}
        </Button>
      </div>
    </div>
  );
}
