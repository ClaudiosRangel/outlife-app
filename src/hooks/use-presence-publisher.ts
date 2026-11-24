// Presença automática: enquanto o app está aberto e o usuário escolheu
// compartilhar a localização (amigos/todos), publica a posição a cada 30 s e
// ao voltar para o primeiro plano. Fica montado no AuthGate (app inteiro), e não
// em uma tela específica. Sem botão "atualizar agora".
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchMyProfile, updateMyLocation, type LocationSharingMode } from "@/lib/api";

export const PRESENCE_INTERVAL_MS = 30_000;

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Geolocalização indisponível"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 15_000,
    });
  });
}

export function usePresencePublisher(userId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  const { data: profile } = useQuery({
    queryKey: ["my-profile", userId],
    queryFn: fetchMyProfile,
    enabled: !!userId && enabled,
  });
  const mode = (profile as { location_sharing_mode?: LocationSharingMode } | null | undefined)
    ?.location_sharing_mode;
  const busyRef = useRef(false);

  useEffect(() => {
    if (!enabled || !userId || !mode || mode === "none") return;
    let cancelled = false;

    const publish = async () => {
      if (busyRef.current || cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      busyRef.current = true;
      try {
        const pos = await getPosition();
        if (cancelled) return;
        await updateMyLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          mode,
        });
        void queryClient.invalidateQueries({ queryKey: ["shared-locations"] });
      } catch {
        // Sem GPS/rede: tenta de novo na próxima janela, sem barulho.
      } finally {
        busyRef.current = false;
      }
    };

    void publish();
    const timer = setInterval(() => void publish(), PRESENCE_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void publish();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, userId, mode, queryClient]);
}
