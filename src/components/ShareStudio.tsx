// Compartilhar a atividade em vários formatos (como o Strava): trajeto e
// estatísticas sobre a sua foto, linha discreta, número gigante e adesivos
// transparentes (PNG) para pôr sobre qualquer foto no Instagram.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Share2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { shareContent } from "@/lib/share";
import { Capacitor } from "@capacitor/core";
import { postToInstagram, useInstagramAppId } from "@/lib/instagram-share";
import {
  generateActivityStory,
  isTransparentStyle,
  STORY_STYLES,
  storyFileName,
  type StoryLatLng,
  type StoryMetric,
  type StoryStyle,
} from "@/lib/story-generator";

type Background = "atividade" | "galeria" | "escuro";

export function ShareStudioSheet({
  open,
  onOpenChange,
  path,
  activityName,
  metrics,
  photoUrl,
  activityId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  path: StoryLatLng[];
  activityName?: string | null;
  metrics: StoryMetric[];
  photoUrl?: string | null;
  activityId: string;
}) {
  const [style, setStyle] = useState<StoryStyle>("completo");
  const [background, setBackground] = useState<Background>(photoUrl ? "atividade" : "escuro");
  const [galleryUrl, setGalleryUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [igBusy, setIgBusy] = useState(false);
  const igAppId = useInstagramAppId();
  const inputRef = useRef<HTMLInputElement>(null);

  const transparent = isTransparentStyle(style);
  const backgroundUrl =
    background === "galeria" ? galleryUrl : background === "atividade" ? (photoUrl ?? null) : null;

  // Estilo inicial: com foto, "Foto + estatísticas"; sem foto, "Completo".
  useEffect(() => {
    if (open) {
      setStyle(photoUrl ? "foto-stats" : "completo");
      setBackground(photoUrl ? "atividade" : "escuro");
    }
  }, [open, photoUrl]);

  useEffect(
    () => () => {
      if (galleryUrl) URL.revokeObjectURL(galleryUrl);
    },
    [galleryUrl],
  );

  // Gera a prévia ao mudar formato/fundo.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    const id = setTimeout(() => {
      generateActivityStory({ style, path, activityName, metrics, backgroundUrl })
        .then((b) => {
          if (cancelled) return;
          setBlob(b);
          setPreviewUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return URL.createObjectURL(b);
          });
        })
        .catch(() => {
          if (!cancelled) toast.error("Não foi possível montar a imagem.");
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // metrics/path mudam de identidade a cada render do pai; o conteúdo é o mesmo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, style, background, backgroundUrl, JSON.stringify(metrics), path.length, activityName]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const share = async () => {
    if (!blob) return;
    setSharing(true);
    try {
      const deepLink = `${window.location.origin}/a/${activityId}`;
      await shareContent({
        file: blob,
        fileName: storyFileName(blob),
        title: "Minha atividade no OutVitar",
        text: `Confira minha atividade no OutVitar! ${deepLink}`,
      });
    } catch {
      toast.error("Não foi possível compartilhar.");
    } finally {
      setSharing(false);
    }
  };

  const postInstagram = async () => {
    if (!blob) return;
    setIgBusy(true);
    try {
      const r = await postToInstagram({ blob, appId: igAppId, transparent });
      if (r !== "stories") {
        if (r.fallback === "instagram-indisponivel") toast.info("Não achei o Instagram neste aparelho. Abrindo o menu de compartilhar.");
        await share();
      }
    } catch {
      toast.error("Não foi possível abrir o Instagram.");
    } finally {
      setIgBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[94vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-display">Compartilhar atividade</SheetTitle>
        </SheetHeader>

        <div className="mt-3 flex justify-center">
          <div
            className="relative aspect-[9/16] w-[44%] min-w-[150px] max-w-[240px] overflow-hidden rounded-2xl border border-border shadow-card"
            style={
              transparent
                ? {
                    background:
                      "repeating-conic-gradient(#3f3f46 0% 25%, #52525b 0% 50%) 50% / 22px 22px",
                  }
                : { background: "#0f172a" }
            }
          >
            {previewUrl && <img src={previewUrl} alt="Prévia" className="h-full w-full object-cover" />}
            {busy && (
              <div className="absolute inset-0 grid place-items-center bg-black/30">
                <Loader2 size={22} className="animate-spin text-white" />
              </div>
            )}
          </div>
        </div>
        {transparent && (
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Imagem transparente (PNG). Salve e coloque sobre qualquer foto ou vídeo no Instagram.
          </p>
        )}

        <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Formato</div>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {STORY_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStyle(s.id)}
              className={`min-w-[132px] shrink-0 rounded-2xl border p-3 text-left ${
                style === s.id ? "border-[#f97316] bg-[#f97316]/10" : "border-border bg-card"
              }`}
            >
              <span className="block text-sm font-semibold leading-tight">{s.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{s.hint}</span>
            </button>
          ))}
        </div>

        {!transparent && (
          <>
            <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fundo</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {photoUrl && (
                <button
                  type="button"
                  onClick={() => setBackground("atividade")}
                  className={`rounded-full border px-3 py-1.5 text-xs ${background === "atividade" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                >
                  📷 Foto da atividade
                </button>
              )}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs ${background === "galeria" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
              >
                <ImagePlus size={13} /> {galleryUrl ? "Trocar foto" : "Escolher da galeria"}
              </button>
              <button
                type="button"
                onClick={() => setBackground("escuro")}
                className={`rounded-full border px-3 py-1.5 text-xs ${background === "escuro" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
              >
                🌲 Fundo escuro
              </button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setGalleryUrl((old) => {
                    if (old) URL.revokeObjectURL(old);
                    return URL.createObjectURL(f);
                  });
                  setBackground("galeria");
                }
                e.target.value = "";
              }}
            />
          </>
        )}

        <button
          type="button"
          onClick={share}
          disabled={!blob || busy || sharing}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f97316] py-3.5 text-sm font-bold text-white shadow-card disabled:opacity-60"
        >
          {sharing ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
          {transparent ? "Compartilhar adesivo" : "Compartilhar"}
        </button>
        {Capacitor.isNativePlatform() && (
          <button
            type="button"
            onClick={postInstagram}
            disabled={!blob || busy || sharing || igBusy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] py-3.5 text-sm font-bold text-white shadow-card disabled:opacity-60"
          >
            {igBusy ? <Loader2 size={16} className="animate-spin" /> : null}
            📸 Postar no Instagram
          </button>
        )}
        <p className="mb-4 mt-2 text-center text-[11px] text-muted-foreground">
          Os números ficam afastados da faixa de cima do Instagram e do WhatsApp.
        </p>
      </SheetContent>
    </Sheet>
  );
}
