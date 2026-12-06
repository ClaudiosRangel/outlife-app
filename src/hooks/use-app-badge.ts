/**
 * Contador no ícone do app (como Instagram/WhatsApp): notificações não lidas +
 * mensagens não lidas. O app atualiza o número sempre que está aberto (a cada
 * 30 s, ao voltar para o app e ao ler algo). Com o app fechado, o número vem
 * no próprio push (campo `badge`, calculado no servidor).
 *
 * Android: o contador aparece nos launchers que suportam (Samsung, Xiaomi,
 * Motorola etc.); no Android puro aparece como ponto. iOS: exige a permissão de
 * notificações (inclui "Indicadores").
 */
import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { fetchUnreadMessagesCount, fetchUnreadNotificationCount } from "@/lib/api";

async function setBadge(count: number): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    try {
      if (count > 0) await nav.setAppBadge?.(count);
      else await nav.clearAppBadge?.();
    } catch {
      /* navegador sem suporte */
    }
    return;
  }
  try {
    const { Badge } = await import("@capawesome/capacitor-badge");
    const { isSupported } = await Badge.isSupported();
    if (!isSupported) return;
    const perm = await Badge.checkPermissions();
    if (perm.display !== "granted") {
      const req = await Badge.requestPermissions();
      if (req.display !== "granted") return;
    }
    if (count > 0) await Badge.set({ count });
    else await Badge.clear();
  } catch {
    /* plugin indisponível nesta build: ignora */
  }
}

export function useAppBadge(): void {
  const { user } = useAuth();
  const { data: notif = 0 } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: fetchUnreadNotificationCount,
    enabled: !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const { data: msgs = 0 } = useQuery({
    queryKey: ["unread-messages-count", user?.id],
    queryFn: fetchUnreadMessagesCount,
    enabled: !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const total = user ? notif + msgs : 0;

  useEffect(() => {
    void setBadge(total);
  }, [total]);
}
