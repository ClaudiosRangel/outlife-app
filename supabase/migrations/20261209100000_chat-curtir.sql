-- ============================================================================
-- Chat: curtir foto/áudio (e qualquer mensagem) com coração.
-- - direct_messages.liked_by: quem curtiu (participantes da conversa).
-- - toggle_direct_message_like: curte/descurte; só participante; avisa o
--   autor quando a outra pessoa curte.
-- Depende de 20261207100000_chat-midia.sql. Idempotente.
-- ============================================================================

ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS liked_by uuid[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.toggle_direct_message_like(_message_id uuid)
RETURNS public.direct_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.direct_messages;
  _liked boolean;
  _name text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO _row FROM public.direct_messages WHERE id = _message_id;
  IF NOT FOUND OR (_row.sender_id <> _uid AND _row.recipient_id <> _uid) THEN
    RAISE EXCEPTION 'message not found';
  END IF;

  _liked := _uid = ANY(COALESCE(_row.liked_by, '{}'));
  UPDATE public.direct_messages
  SET liked_by = CASE
    WHEN _liked THEN array_remove(COALESCE(liked_by, '{}'), _uid)
    ELSE array_append(COALESCE(liked_by, '{}'), _uid)
  END
  WHERE id = _message_id
  RETURNING * INTO _row;

  -- Avisa o autor quando a OUTRA pessoa curte (best-effort).
  IF NOT _liked AND _row.sender_id <> _uid THEN
    BEGIN
      SELECT full_name INTO _name FROM public.profiles WHERE id = _uid;
      INSERT INTO public.notifications (recipient_id, type, payload, is_read)
      VALUES (
        _row.sender_id,
        'direct_message',
        jsonb_build_object(
          'sender_id', _uid,
          'sender_name', COALESCE(_name, 'Alguém'),
          'preview', CASE
            WHEN _row.media_type = 'image' THEN '❤️ curtiu sua foto'
            WHEN _row.media_type = 'audio' THEN '❤️ curtiu seu áudio'
            ELSE '❤️ curtiu sua mensagem'
          END
        ),
        false
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  RETURN _row;
END;
$function$;
REVOKE ALL ON FUNCTION public.toggle_direct_message_like(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.toggle_direct_message_like(uuid) TO authenticated;
