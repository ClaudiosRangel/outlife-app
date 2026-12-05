// Seletor de mídias do post (estilo Instagram): várias fotos e vídeos da
// galeria de uma vez, ou direto da câmera (foto ou vídeo). Mostra miniaturas
// com X para remover. Vídeos passam pelas mesmas validações de antes
// (tipo, tamanho e duração).
import { useEffect, useRef } from "react";
import { Camera, Images, Video, X } from "lucide-react";
import { toast } from "sonner";
import { validateVideoDuration, validateVideoFileMeta, videoRejectionMessage } from "@/lib/video-validation";
import { readVideoDurationSeconds } from "@/lib/video-duration";

export const MAX_POST_MEDIA = 10;

export type PickedMedia = { id: string; file: File; type: "image" | "video"; preview: string };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

async function toPicked(file: File): Promise<PickedMedia | null> {
  const isVideo = file.type.startsWith("video/");
  if (isVideo) {
    const meta = validateVideoFileMeta({ type: file.type, size: file.size });
    if (!meta.ok) {
      toast.error(videoRejectionMessage(meta.reason));
      return null;
    }
    const seconds = await readVideoDurationSeconds(file);
    if (!validateVideoDuration(seconds).ok) {
      toast.error(videoRejectionMessage("duration"));
      return null;
    }
  } else if (file.type && !IMAGE_TYPES.includes(file.type) && !file.type.startsWith("image/")) {
    toast.error("Arquivo não suportado.");
    return null;
  }
  return {
    id: crypto.randomUUID(),
    file,
    type: isVideo ? "video" : "image",
    preview: URL.createObjectURL(file),
  };
}

export function MediaPicker({
  items,
  onChange,
}: {
  items: PickedMedia[];
  onChange: (next: PickedMedia[]) => void;
}) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const photoCamRef = useRef<HTMLInputElement>(null);
  const videoCamRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Libera as prévias ao desmontar.
  useEffect(() => () => itemsRef.current.forEach((m) => URL.revokeObjectURL(m.preview)), []);

  const add = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = MAX_POST_MEDIA - itemsRef.current.length;
    if (room <= 0) {
      toast.error(`Máximo de ${MAX_POST_MEDIA} fotos e vídeos por post.`);
      return;
    }
    const list = Array.from(files);
    if (list.length > room) toast.info(`Só cabem mais ${room}. As demais foram ignoradas.`);
    const picked: PickedMedia[] = [];
    for (const f of list.slice(0, room)) {
      const p = await toPicked(f);
      if (p) picked.push(p);
    }
    if (picked.length > 0) onChange([...itemsRef.current, ...picked]);
  };

  const remove = (id: string) => {
    const m = items.find((x) => x.id === id);
    if (m) URL.revokeObjectURL(m.preview);
    onChange(items.filter((x) => x.id !== id));
  };

  const input = (ref: React.RefObject<HTMLInputElement | null>, accept: string, opts: { multiple?: boolean; capture?: boolean }) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={opts.multiple}
      {...(opts.capture ? { capture: "environment" as const } : {})}
      className="hidden"
      onChange={(e) => {
        const files = e.target.files;
        void add(files).finally(() => {
          e.target.value = "";
        });
      }}
    />
  );

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border bg-secondary/50 py-4 text-xs font-semibold active:scale-[0.97]"
        >
          <Images size={22} className="text-primary" /> Galeria
        </button>
        <button
          type="button"
          onClick={() => photoCamRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border bg-secondary/50 py-4 text-xs font-semibold active:scale-[0.97]"
        >
          <Camera size={22} className="text-primary" /> Tirar foto
        </button>
        <button
          type="button"
          onClick={() => videoCamRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border bg-secondary/50 py-4 text-xs font-semibold active:scale-[0.97]"
        >
          <Video size={22} className="text-primary" /> Gravar vídeo
        </button>
      </div>
      {input(galleryRef, "image/*,video/mp4,video/webm,video/quicktime", { multiple: true })}
      {input(photoCamRef, "image/*", { capture: true })}
      {input(videoCamRef, "video/*", { capture: true })}

      {items.length > 0 && (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {items.map((m, i) => (
              <div key={m.id} className="relative aspect-square overflow-hidden rounded-xl bg-secondary">
                {m.type === "video" ? (
                  <video src={m.preview} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                ) : (
                  <img src={m.preview} alt="" className="h-full w-full object-cover" />
                )}
                {m.type === "video" && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    vídeo
                  </span>
                )}
                {i === 0 && (
                  <span className="absolute left-1 top-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    capa
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => remove(m.id)}
                  aria-label="Remover"
                  className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
          <p className="mt-1 text-right text-[11px] text-muted-foreground">
            {items.length}/{MAX_POST_MEDIA}
          </p>
        </>
      )}
    </div>
  );
}
