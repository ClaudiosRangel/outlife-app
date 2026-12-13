// Abre a tela de notificações do OutVitar nas configurações do celular.
// Depois que a pessoa nega a permissão, Android e iPhone não mostram o pedido
// de novo: o único caminho é ligar nas configurações.
import { Capacitor } from "@capacitor/core";
import { LocationTracking } from "@outlife/capacitor-location-tracking";

type WithSettings = { openNotificationSettings?: () => Promise<void> };

/** true quando abriu as configurações; false quando não deu (web ou app antigo). */
export async function openNotificationSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    // O método é nativo (plugin do próprio app); a chamada passa direto pela
    // ponte do Capacitor.
    await (LocationTracking as unknown as WithSettings).openNotificationSettings?.();
    return true;
  } catch {
    return false;
  }
}
