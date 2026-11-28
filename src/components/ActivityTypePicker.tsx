// "O que você vai fazer?": seletor de modalidade em tela cheia, aberto ao tocar
// em Gravar. Botões grandes (fáceis de tocar na trilha), a última usada em
// destaque e "Ver todas" para as demais.
import { useMemo, useState } from "react";
import { ChevronDown, Star, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getActivityIcon } from "@/lib/activity-icons";
import { orderActivityOptions } from "@/lib/preferred-activity";

export type ActivityOption = { code: string; name: string; iconKey: string };

const VISIBLE_COUNT = 6;

export function ActivityTypePicker({
  options,
  preferred,
  onPick,
  onClose,
}: {
  options: ActivityOption[];
  preferred: string | null;
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const ordered = useMemo(() => orderActivityOptions(options, preferred), [options, preferred]);
  const shown = showAll ? ordered : ordered.slice(0, VISIBLE_COUNT);
  const label = (o: ActivityOption) => t(`activity.activityTypes.${o.code}`, { defaultValue: o.name });
  const preferredOpt = preferred ? options.find((o) => o.code === preferred) : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="O que você vai fazer?"
      className="fixed inset-0 z-[1500] flex flex-col overflow-y-auto bg-background"
      style={{ paddingTop: "max(1rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="flex items-center justify-between px-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="grid h-11 w-11 place-items-center rounded-full bg-secondary"
        >
          <X size={20} />
        </button>
        <span className="w-11" />
      </div>
      <h1 className="mt-4 px-5 text-center font-display text-2xl font-semibold">O que você vai fazer?</h1>

      <div className="mt-6 grid grid-cols-3 gap-3 px-5">
        {shown.map((o) => {
          const { Icon } = getActivityIcon(o.iconKey);
          const isPreferred = o.code === preferred;
          return (
            <button
              key={o.code}
              type="button"
              onClick={() => onPick(o.code)}
              className={`relative flex aspect-square flex-col items-center justify-center gap-2 rounded-3xl border-2 p-2 text-center shadow-card transition-transform active:scale-95 ${
                isPreferred ? "border-primary bg-primary/10" : "border-transparent bg-card"
              }`}
            >
              {isPreferred && <Star size={14} className="absolute right-2 top-2 fill-primary text-primary" />}
              <Icon size={34} aria-hidden className="text-primary" />
              <span className="text-sm font-semibold leading-tight">{label(o)}</span>
            </button>
          );
        })}
      </div>

      {!showAll && ordered.length > VISIBLE_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mx-auto mt-4 inline-flex items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold text-primary"
        >
          Ver todas ({ordered.length}) <ChevronDown size={16} />
        </button>
      )}

      {preferredOpt && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          <Star size={13} className="mr-1 inline fill-primary text-primary" />
          Última usada: <span className="font-semibold text-foreground">{label(preferredOpt)}</span>
        </p>
      )}
    </div>
  );
}
