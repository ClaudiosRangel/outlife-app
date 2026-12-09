import { useRef, useState } from "react";
import { SafeImage } from "@/components/SafeImage";
import { SafeVideo } from "@/components/SafeVideo";
import type { CardMedia } from "@/lib/community-card";
import { ActivityRouteMap } from "@/components/community/ActivityRouteMap";

/**
 * Carrossel horizontal (scroll-snap) das mídias do card: mapa, fotos, vídeos.
 * Com 1 mídia, exibe sem controles. Com mais, mostra "1/3" no canto e as
 * bolinhas embaixo, como no Instagram.
 */
export function MediaCarousel({
  media,
  fallbackSrc,
  poster,
  onPressMain,
  mainAriaLabel,
}: {
  media: CardMedia[];
  fallbackSrc: string;
  /** Poster para o vídeo (foto/mapa do post). */
  poster?: string;
  /** Ação ao tocar numa mídia de imagem/mapa (ex.: abrir a atividade). */
  onPressMain?: () => void;
  mainAriaLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  if (media.length === 0) return null;

  if (media.length === 1) {
    return <MediaItem item={media[0]} fallbackSrc={fallbackSrc} poster={poster} onPress={onPressMain} ariaLabel={mainAriaLabel} />;
  }

  const onScroll = () => {
    const el = ref.current;
    if (!el || el.clientWidth === 0) return;
    setIndex(Math.max(0, Math.min(media.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
  };

  return (
    <div className="relative">
      <div ref={ref} onScroll={onScroll} className="flex snap-x snap-mandatory overflow-x-auto scrollbar-hide">
        {media.map((m, i) => (
          <div key={`${m.kind}-${i}`} className="w-full shrink-0 snap-center">
            <MediaItem item={m} fallbackSrc={fallbackSrc} poster={poster} onPress={onPressMain} ariaLabel={mainAriaLabel} />
          </div>
        ))}
      </div>
      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
        {index + 1}/{media.length}
      </span>
      <div className="flex justify-center gap-1.5 py-2">
        {media.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 rounded-full transition-all ${i === index ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/40"}`}
          />
        ))}
      </div>
    </div>
  );
}

function MediaItem({
  item,
  fallbackSrc,
  poster,
  onPress,
  ariaLabel,
}: {
  item: CardMedia;
  fallbackSrc: string;
  poster?: string;
  onPress?: () => void;
  ariaLabel?: string;
}) {
  if (item.kind === "video") {
    return <SafeVideo src={item.url} posterSrc={poster} />;
  }
  if (item.kind === "route") {
    return (
      <button type="button" className="block w-full" onClick={onPress} aria-label={ariaLabel}>
        <ActivityRouteMap activityId={item.url} />
      </button>
    );
  }
  return (
    <SafeImage
      src={item.url}
      alt=""
      fallbackSrc={fallbackSrc}
      onClick={onPress}
      ariaLabel={ariaLabel}
    />
  );
}
