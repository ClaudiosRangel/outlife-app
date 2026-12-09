/**
 * Gravação de áudio de voz para o chat (estilo WhatsApp): toque no microfone
 * para gravar, veja o tempo, envie ou descarte. Limite de 3 minutos.
 *
 * Formato: prefere AAC em MP4 (toca em Android e iPhone); se o aparelho não
 * gravar MP4, usa WebM/Opus.
 */
import { useEffect, useRef, useState } from "react";
import { Mic, Send, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

export const MAX_VOICE_MS = 3 * 60 * 1000;

function pickAudioMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/aac", "audio/webm;codecs=opus", "audio/webm"];
  return candidates.find((c) => {
    try {
      return MediaRecorder.isTypeSupported(c);
    } catch {
      return false;
    }
  });
}

export function formatVoiceTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type Props = {
  disabled?: boolean;
  sending?: boolean;
  /** Chamado com o áudio gravado e a duração. */
  onSend: (blob: Blob, durationMs: number) => void;
  /** Avisa a tela quando está gravando (para esconder o campo de texto). */
  onRecordingChange?: (recording: boolean) => void;
};

export function VoiceRecorder({ disabled, sending, onSend, onRecordingChange }: Props) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const sendOnStopRef = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
    setElapsed(0);
    onRecordingChange?.(false);
  };

  useEffect(() => () => {
    sendOnStopRef.current = false;
    try {
      recorderRef.current?.stop();
    } catch {
      /* já parado */
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (tickRef.current) clearInterval(tickRef.current);
  }, []);

  const stop = (send: boolean) => {
    sendOnStopRef.current = send;
    try {
      recorderRef.current?.stop();
    } catch {
      cleanup();
    }
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este aparelho não permite gravar áudio pelo app.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("Permita o acesso ao microfone nas configurações do celular para enviar áudio.");
      return;
    }
    const mimeType = pickAudioMime();
    let rec: MediaRecorder;
    try {
      rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      toast.error("Não foi possível iniciar a gravação.");
      return;
    }
    streamRef.current = stream;
    recorderRef.current = rec;
    chunksRef.current = [];
    sendOnStopRef.current = false;
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const durationMs = Date.now() - startedAtRef.current;
      const type = (rec.mimeType || mimeType || "audio/mp4").split(";")[0];
      const blob = new Blob(chunksRef.current, { type });
      const send = sendOnStopRef.current;
      cleanup();
      if (!send) return;
      if (durationMs < 800 || blob.size === 0) {
        toast.info("Áudio muito curto.");
        return;
      }
      onSend(blob, Math.min(durationMs, MAX_VOICE_MS));
    };
    startedAtRef.current = Date.now();
    rec.start(250);
    setRecording(true);
    onRecordingChange?.(true);
    tickRef.current = setInterval(() => {
      const ms = Date.now() - startedAtRef.current;
      setElapsed(ms);
      if (ms >= MAX_VOICE_MS) stop(true);
    }, 250);
  };

  if (!recording) {
    return (
      <button
        type="button"
        onClick={() => void start()}
        disabled={disabled || sending}
        aria-label="Gravar áudio"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground active:scale-95 disabled:opacity-50"
      >
        {sending ? <Loader2 size={16} className="animate-spin" /> : <Mic size={18} />}
      </button>
    );
  }

  return (
    <div className="flex flex-1 items-center gap-2">
      <button
        type="button"
        onClick={() => stop(false)}
        aria-label="Descartar áudio"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-red-600"
      >
        <Trash2 size={18} />
      </button>
      <div className="flex flex-1 items-center gap-2 rounded-full bg-secondary px-3 py-2 text-sm">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
        <span className="tabular-nums">{formatVoiceTime(elapsed)}</span>
        <span className="truncate text-xs text-muted-foreground">Gravando… (máx. 3 min)</span>
      </div>
      <button
        type="button"
        onClick={() => stop(true)}
        aria-label="Enviar áudio"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground active:scale-95"
      >
        <Send size={16} />
      </button>
    </div>
  );
}

/** Balão de áudio: tocar/pausar com barra de progresso. */
export function VoiceMessage({ src, durationMs, mine }: { src?: string; durationMs?: number | null; mine: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const total = durationMs && durationMs > 0 ? durationMs : 0;

  useEffect(() => () => audioRef.current?.pause(), []);

  const toggle = () => {
    if (!src) return;
    if (!audioRef.current) {
      const a = new Audio(src);
      a.ontimeupdate = () => {
        const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : total;
        setProgress(d > 0 ? Math.min(1, (a.currentTime * 1000) / d) : 0);
      };
      a.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      a.onerror = () => {
        setPlaying(false);
        toast.error("Não foi possível tocar o áudio.");
      };
      audioRef.current = a;
    }
    const a = audioRef.current;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      void a.play().then(() => setPlaying(true)).catch(() => toast.error("Não foi possível tocar o áudio."));
    }
  };

  return (
    <div className="flex min-w-[11rem] items-center gap-2">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        disabled={!src}
        aria-label={playing ? "Pausar áudio" : "Tocar áudio"}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
          mine ? "bg-white/20 text-white" : "bg-primary text-primary-foreground"
        } disabled:opacity-50`}
      >
        {!src ? (
          <Loader2 size={14} className="animate-spin" />
        ) : playing ? (
          <span className="flex gap-0.5">
            <span className="h-3 w-1 rounded-sm bg-current" />
            <span className="h-3 w-1 rounded-sm bg-current" />
          </span>
        ) : (
          <span className="ml-0.5 h-0 w-0 border-y-[6px] border-l-[9px] border-y-transparent border-l-current" />
        )}
      </button>
      <div className="flex-1">
        <div className={`h-1.5 w-full overflow-hidden rounded-full ${mine ? "bg-white/30" : "bg-secondary"}`}>
          <div
            className={`h-full rounded-full ${mine ? "bg-white" : "bg-primary"}`}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <div className="mt-1 text-[10px] tabular-nums opacity-80">{formatVoiceTime(total)}</div>
      </div>
    </div>
  );
}
