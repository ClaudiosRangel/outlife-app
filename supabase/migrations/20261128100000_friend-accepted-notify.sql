-- Pedido de amizade aceito: avisa quem pediu (notificação 'friend_accepted' +
-- push pelo trigger de dispatch já existente). O pedido continua gerando
-- 'friend_request' para quem recebe (notify_on_friend_request).
-- Idempotente.

CREATE OR REPLACE FUNCTION public.notify_on_friend_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' AND COALESCE(OLD.status, '') = 'pending' THEN
    INSERT INTO public.notifications (recipient_id, type, payload)
    VALUES (
      NEW.requester_id,
      'friend_accepted',
      jsonb_build_object('accepterId', NEW.addressee_id, 'friendshipId', NEW.id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_friend_accepted ON public.user_friends;
CREATE TRIGGER trg_notify_on_friend_accepted
  AFTER UPDATE OF status ON public.user_friends
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_friend_accepted();
