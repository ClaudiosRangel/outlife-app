// SOS (socorro): estado do próprio usuário + ações de ligar/desligar.
// O SOS fica ativo até o PRÓPRIO usuário desligar (não expira sozinho).
import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchMyProfile, notifyFriendsSos, setSos } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Geolocalização indisponível"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 5_000,
    });
  });
}

export function useSos() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const { data: profile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user,
  });
  const p = profile as { sos_active?: boolean; sos_since?: string | null } | null | undefined;
  const active = !!p?.sos_active;

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["my-profile"] }),
      queryClient.invalidateQueries({ queryKey: ["shared-locations"] }),
    ]);
  }, [queryClient]);

  const trigger = useCallback(async () => {
    setPending(true);
    try {
      const pos = await getPosition();
      await setSos(true, { lat: pos.coords.latitude, lng: pos.coords.longitude });
      const sent = await notifyFriendsSos();
      await refresh();
      toast.error(
        sent > 0
          ? `SOS enviado para ${sent} ${sent === 1 ? "amigo" : "amigos"}.`
          : "SOS ativado. Você ainda não tem amigos para avisar.",
      );
    } catch (e) {
      const err = e as { code?: number; message?: string };
      toast.error(
        err.code === 1
          ? "Permita a localização para enviar o SOS."
          : (err.message ?? "Não foi possível enviar o SOS. Tente de novo."),
      );
    } finally {
      setPending(false);
    }
  }, [refresh]);

  const cancel = useCallback(async () => {
    setPending(true);
    try {
      await setSos(false);
      await refresh();
      toast.success("SOS desativado.");
    } catch (e) {
      toast.error((e as Error).message ?? "Não foi possível desativar o SOS.");
    } finally {
      setPending(false);
    }
  }, [refresh]);

  return { active, since: p?.sos_since ?? null, pending, trigger, cancel };
}
