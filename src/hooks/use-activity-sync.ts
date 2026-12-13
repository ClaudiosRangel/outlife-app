import { useEffect } from "react";
import { toast } from "sonner";
import { countQueued, flushQueue } from "@/lib/activity-storage";
import { retryPendingRemotePhotos } from "@/lib/activity-photos";

/**
 * Envia as atividades guardadas no aparelho. Roda na RAIZ do app (antes só
 * rodava ao abrir a tela de gravação, e uma atividade guardada podia ficar
 * esquecida): ao abrir o app, quando a internet volta, quando o app volta do
 * segundo plano e, enquanto houver pendências, a cada 2 minutos.
 */
export function useActivitySync(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      try {
        // Fotos do percurso que falharam ao subir: tenta de novo SEMPRE (antes
        // só tentava quando havia atividade na fila, e elas ficavam presas).
        await retryPendingRemotePhotos().catch(() => {});
        if ((await countQueued()) === 0) return;
        const { synced } = await flushQueue();
        if (!cancelled && synced > 0) {
          toast.success(
            synced === 1
              ? "1 atividade guardada no aparelho foi enviada."
              : `${synced} atividades guardadas no aparelho foram enviadas.`,
          );
        }
      } catch {
        /* silencioso: tenta de novo depois */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    void run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(run, 2 * 60 * 1000);
    return () => {
      cancelled = true;
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [enabled]);
}
