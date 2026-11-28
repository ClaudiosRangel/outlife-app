-- Só quem RECEBEU o pedido pode aceitá-lo. A policy de UPDATE de user_friends
-- deixa os dois lados atualizarem a linha, então quem enviou podia marcar o
-- próprio pedido como aceito. Idempotente.

CREATE OR REPLACE FUNCTION public.guard_friend_accept()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted'
     AND auth.uid() IS NOT NULL AND auth.uid() <> OLD.addressee_id THEN
    RAISE EXCEPTION 'Só quem recebeu o pedido pode aceitá-lo';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_friend_accept ON public.user_friends;
CREATE TRIGGER trg_guard_friend_accept
  BEFORE UPDATE OF status ON public.user_friends
  FOR EACH ROW EXECUTE FUNCTION public.guard_friend_accept();
