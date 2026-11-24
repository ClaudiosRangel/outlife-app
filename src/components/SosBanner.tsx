// Faixa vermelha fixa enquanto o SOS do próprio usuário está ativo, em qualquer
// tela do app, com o botão para desligar (só o dono desliga).
import { Siren } from "lucide-react";
import { useSos } from "@/hooks/use-sos";

export function SosBanner() {
  const { active, pending, cancel } = useSos();
  if (!active) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[2000] flex items-center gap-3 bg-red-600 px-4 py-2 text-white shadow-lg"
      style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
    >
      <Siren size={20} className="shrink-0 animate-pulse" />
      <div className="min-w-0 flex-1 text-sm font-semibold leading-tight">
        SOS ativo. Seus amigos veem sua posição em vermelho.
      </div>
      <button
        type="button"
        onClick={() => void cancel()}
        disabled={pending}
        className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-red-700 disabled:opacity-60"
      >
        Desativar SOS
      </button>
    </div>
  );
}
