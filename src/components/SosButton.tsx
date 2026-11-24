// Botão de socorro (SOS) exibido sobre o mapa do Explorar. Pede confirmação
// antes de disparar, para evitar toque acidental.
import { useState } from "react";
import { Siren } from "lucide-react";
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
      <button
        type="button"
        onClick={() => (active ? void cancel() : setOpen(true))}
        disabled={pending}
        aria-label={active ? "Desativar SOS" : "Pedir socorro (SOS)"}
        className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-white shadow-lg disabled:opacity-60 ${
          active ? "bg-red-800 ring-2 ring-white" : "bg-red-600"
        }`}
      >
        <Siren size={15} className={active ? "animate-pulse" : ""} />
        {active ? "Desativar SOS" : "SOS"}
      </button>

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
