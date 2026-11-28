// Depois de aceitar um pedido de amizade: "Seguir de volta?". A amizade já é
// dos dois lados; seguir de volta faz as publicações da pessoa aparecerem
// como "Seguindo" na Comunidade.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { followAuthor } from "@/lib/api";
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

export type FollowBackTarget = { id: string; name: string } | null;

export function FollowBackDialog({
  target,
  onClose,
}: {
  target: FollowBackTarget;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const followMut = useMutation({
    mutationFn: (id: string) => followAuthor(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["followed-authors"] });
      void qc.invalidateQueries({ queryKey: ["friends"] });
      toast.success(`Agora você segue ${target?.name ?? "essa pessoa"}.`);
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AlertDialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Vocês agora são amigos 🎉</AlertDialogTitle>
          <AlertDialogDescription>
            Quer seguir {target?.name ?? "essa pessoa"} de volta? Assim as publicações dela aparecem
            para você na Comunidade.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Agora não</AlertDialogCancel>
          <AlertDialogAction
            disabled={followMut.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (target) followMut.mutate(target.id);
            }}
          >
            Seguir de volta
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
