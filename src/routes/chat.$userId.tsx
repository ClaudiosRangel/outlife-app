/**
 * Ponto 4 — Chat privado 1:1 com um usuário (mesmo sem ser amigo).
 * Histórico + envio de mensagens. Marca as recebidas como lidas ao abrir.
 * Mensagem própria ainda NÃO lida pode ser editada ou excluída (toque nela).
 * Atualização por polling leve (a base é Supabase; realtime opcional futuro).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send, Loader2, Pencil, Trash2, X, Check, CheckCheck, ImagePlus, Heart } from "lucide-react";
import { VoiceMessage, VoiceRecorder } from "@/components/chat/VoiceRecorder";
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
  sendDirectMedia,
  signChatMediaUrls,
  deleteChatMediaFile,
  toggleDirectMessageLike,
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
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [photoViewer, setPhotoViewer] = useState<string | null>(null);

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

  // Links temporários das fotos/áudios (área privada da conversa).
  const mediaPaths = messages.map((m) => m.media_path).filter((p): p is string => !!p);
  const { data: mediaUrls = {} } = useQuery({
    queryKey: ["chat-media-urls", userId, mediaPaths.join("|")],
    queryFn: () => signChatMediaUrls(mediaPaths),
    enabled: mediaPaths.length > 0,
    staleTime: 50 * 60 * 1000,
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

  // Curtidas: resposta imediata na tela; o servidor confirma em seguida.
  const [likeOverride, setLikeOverride] = useState<Record<string, boolean>>({});
  const isLikedByMe = (m: { id: string; liked_by?: string[] | null }) =>
    likeOverride[m.id] ?? (!!user && (m.liked_by ?? []).includes(user.id));
  const likeMut = useMutation({
    mutationFn: (id: string) => toggleDirectMessageLike(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", userId] }),
    onError: (_e, id) => {
      setLikeOverride((o) => {
        const next = { ...o };
        delete next[id];
        return next;
      });
      toast.error("Não foi possível curtir agora.");
    },
  });
  const toggleLike = (m: { id: string; liked_by?: string[] | null }) => {
    setLikeOverride((o) => ({ ...o, [m.id]: !isLikedByMe(m) }));
    likeMut.mutate(m.id);
  };
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);

  const mediaMut = useMutation({
    mutationFn: (v: { kind: "image" | "audio"; blob: Blob; durationMs?: number }) =>
      sendDirectMedia(userId, v.kind, v.blob, { durationMs: v.durationMs }),
    onSuccess: () => refresh(),
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar."),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const path = messages.find((x) => x.id === id)?.media_path;
      await deleteDirectMessage(id);
      if (path) await deleteChatMediaFile(path);
    },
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
  const hasText = text.trim().length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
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
            const isMedia = !!m.media_type;
            const mediaUrl = m.media_path ? mediaUrls[m.media_path] : undefined;
            const editable = mine && !m.read_at;
            const editing = editingId === m.id;
            return (
              <div key={m.id} className={`flex items-center gap-1 ${mine ? "justify-end" : "justify-start"}`}>
                {editable && !editing && (
                  <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                    {!isMedia && (
                      <button
                        type="button"
                        aria-label="Editar mensagem"
                        onClick={() => startEdit(m.id, m.text)}
                        className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Excluir mensagem"
                      disabled={deleteMut.isPending}
                      onClick={() => {
                        if (window.confirm("Excluir esta mensagem?")) deleteMut.mutate(m.id);
                      }}
                      className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
                <div
                  onClick={(e) => {
                    // Toque duplo em qualquer mensagem curte/descurte.
                    if (m.media_type === "image") return;
                    e.stopPropagation();
                    const now = Date.now();
                    const last = lastTapRef.current;
                    if (last && last.id === m.id && now - last.at < 320) {
                      lastTapRef.current = null;
                      toggleLike(m);
                      return;
                    }
                    lastTapRef.current = { id: m.id, at: now };
                  }}
                  className={`max-w-[75%] rounded-2xl px-3 py-2 text-left text-sm ${
                    mine ? "bg-primary text-primary-foreground" : "bg-card shadow-card"
                  } ${editing ? "ring-2 ring-offset-2 ring-primary" : ""}`}
                >
                  {m.media_type === "image" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        // Toque duplo curte (como no Instagram); toque simples abre.
                        const now = Date.now();
                        const last = lastTapRef.current;
                        if (last && last.id === m.id && now - last.at < 320) {
                          lastTapRef.current = null;
                          if (!isLikedByMe(m)) toggleLike(m);
                          return;
                        }
                        lastTapRef.current = { id: m.id, at: now };
                        setTimeout(() => {
                          if (lastTapRef.current?.id === m.id && lastTapRef.current.at === now) {
                            lastTapRef.current = null;
                            if (mediaUrl) setPhotoViewer(mediaUrl);
                          }
                        }, 330);
                      }}
                      className="-mx-1 -mt-0.5 mb-1 block overflow-hidden rounded-xl"
                    >
                      {mediaUrl ? (
                        <img src={mediaUrl} alt="Foto" loading="lazy" className="max-h-64 w-56 object-cover" />
                      ) : (
                        <span className="grid h-40 w-56 place-items-center bg-black/10">
                          <Loader2 size={18} className="animate-spin" />
                        </span>
                      )}
                    </button>
                  )}
                  {m.media_type === "audio" && (
                    <VoiceMessage src={mediaUrl} durationMs={m.media_duration_ms} mine={mine} />
                  )}
                  {(!isMedia || m.text) && <span className="whitespace-pre-wrap break-words">{m.text}</span>}
                  {(() => {
                    const likedByMe = isLikedByMe(m);
                    const othersLiked = (m.liked_by ?? []).some((id) => id !== user?.id);
                    const count = Number(likedByMe) + Number(othersLiked);
                    // Texto: o coração só aparece quando alguém curtiu (curtir
                    // é com toque duplo ou pelo coração ao lado do balão).
                    if (!isMedia && count === 0) return null;
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLike(m);
                        }}
                        aria-label={likedByMe ? "Descurtir" : "Curtir"}
                        className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          mine ? "bg-white/15" : "bg-secondary"
                        }`}
                      >
                        <Heart
                          size={13}
                          className={likedByMe ? "fill-red-500 text-red-500" : othersLiked ? "fill-red-400 text-red-400" : ""}
                        />
                        {count > 0 ? count : "Curtir"}
                      </button>
                    );
                  })()}
                  {mine && (
                    <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-80">
                      {m.edited_at && <span>editada</span>}
                      {m.read_at ? <CheckCheck size={12} /> : <Check size={12} />}
                      <span>{m.read_at ? "lida" : "enviada"}</span>
                    </span>
                  )}
                </div>
                {/* Curtir mensagem recebida (texto): coração ao lado do balão. */}
                {!mine && !isMedia && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(m);
                    }}
                    aria-label={isLikedByMe(m) ? "Descurtir" : "Curtir"}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground"
                  >
                    <Heart size={15} className={isLikedByMe(m) ? "fill-red-500 text-red-500" : ""} />
                  </button>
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
      {mediaMut.isPending && (
        <div className="flex items-center gap-2 border-t border-border bg-secondary px-3 py-1.5 text-xs">
          <Loader2 size={12} className="animate-spin" /> Enviando…
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-border bg-card p-3" style={{ paddingBottom: "calc(var(--sab) + 0.75rem)" }}>
        {/* Foto: galeria ou câmera (o celular oferece as duas opções). */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) mediaMut.mutate({ kind: "image", blob: f });
          }}
        />
        {!recordingVoice && !editingId && (
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            disabled={mediaMut.isPending}
            aria-label="Enviar foto"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            <ImagePlus size={20} />
          </button>
        )}
        {!recordingVoice && (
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
        )}
        {/* Sem texto: microfone (como no WhatsApp). Com texto: enviar. */}
        {hasText || editingId ? (
          <Button size="icon" className="shrink-0 rounded-full" onClick={handleSend} disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : editingId ? (
              <Check size={16} />
            ) : (
              <Send size={16} />
            )}
          </Button>
        ) : (
          <VoiceRecorder
            sending={mediaMut.isPending}
            onRecordingChange={setRecordingVoice}
            onSend={(blob, durationMs) => mediaMut.mutate({ kind: "audio", blob, durationMs })}
          />
        )}
      </div>
      {photoViewer && (
        <button
          type="button"
          aria-label="Fechar"
          onClick={() => setPhotoViewer(null)}
          className="fixed inset-0 z-[3000] grid place-items-center bg-black/95 p-4"
        >
          <span
            className="absolute right-4 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white"
            style={{ top: "calc(var(--sat, 0px) + 0.75rem)" }}
          >
            <X size={20} />
          </span>
          <img src={photoViewer} alt="Foto" className="max-h-full max-w-full rounded-xl object-contain" />
        </button>
      )}
    </div>
  );
}
