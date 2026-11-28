// Reações rápidas numa publicação (🔥 💪 👏 ⛰️). Toque liga/desliga a sua
// reação; o número mostra o total de cada uma.
import { useState } from "react";
import { REACTIONS, type ReactionKey, type ReactionSummary } from "@/lib/engagement";

export function ReactionBar({
  summary,
  onToggle,
}: {
  summary: ReactionSummary | undefined;
  onToggle: (key: ReactionKey, on: boolean) => void;
}) {
  const [popped, setPopped] = useState<ReactionKey | null>(null);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {REACTIONS.map((r) => {
        const s = summary?.[r.key];
        const mine = !!s?.mine;
        const total = s?.total ?? 0;
        return (
          <button
            key={r.key}
            type="button"
            aria-label={`${r.label}${mine ? " (você reagiu)" : ""}`}
            aria-pressed={mine}
            onClick={() => {
              if (!mine) {
                setPopped(r.key);
                window.setTimeout(() => setPopped(null), 500);
              }
              onToggle(r.key, !mine);
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm transition-colors ${
              mine ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-card text-foreground"
            }`}
          >
            <span className={popped === r.key ? "inline-block animate-[ov-heart-pop_0.5s_ease-out]" : "inline-block"}>
              {r.emoji}
            </span>
            {total > 0 && <span className="tabular-nums">{total}</span>}
          </button>
        );
      })}
    </div>
  );
}
