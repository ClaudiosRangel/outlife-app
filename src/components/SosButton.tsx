// Botão de socorro (SOS) exibido sobre o mapa. Pede confirmação antes de
// disparar. Enquanto envia mostra "Enviando…"; ativo, pisca com ondas vermelhas
// até o próprio usuário desativar.
import { useState } from "react";
import { Loader2, Siren } from "lucide-react";
import { useSos } from "@/hooks/use-sos";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function SosButton() {
  const { active, pending, trigger, cancel } = useSos();
  const [open, setOpen] = useState(false);

  return (
    <>
      <span className="relative inline-flex">
        {active && (
          <>
            <span
              className="pointer-events-none absolute inset-0 rounded-full bg-red-500"
              style={{ animation: "ov-sos-ring 1.4s ease-out infinite" }}
            />
            <span
              className="pointer-events-none absolute inset-0 rounded-full bg-red-500"
              style={{ animation: "ov-sos-ring 1.4s ease-out 0.7s infinite" }}
            />
          </>
        )}
        <button
          type="button"
          onClick={() => (active ? void cancel() : setOpen(true))}
          disabled={pending}
          aria-label={active ? "Desativar SOS" : "Pedir socorro (SOS)"}
          className={`relative flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white shadow-lg disabled:opacity-80 ${
            active ? "bg-red-700 ring-2 ring-white" : "bg-red-600"
          }`}
          style={active ? { animation: "ov-sos-pulse 1.2s ease-in-out infinite" } : undefined}
        >
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Siren size={16} />}
          {pending ? "Enviando…" : active ? "SOS ATIVO · Desativar" : "SOS"}
        </button>
      </span>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pedir socorro?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os seus amigos serão avisados e verão sua posição em vermelho no mapa. O
              alerta só termina quando você desativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => void trigger()}
            >
              Enviar SOS
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
