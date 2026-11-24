-- 1) Corrige set_sos: location_sharing_mode é o ENUM public.location_sharing_mode
--    e sos_prev_mode é text. O CASE misturava os dois tipos
--    ("CASE types location_sharing_mode and text cannot be matched").
-- 2) Chat: o remetente pode editar ou excluir a própria mensagem enquanto ela
--    não foi lida (read_at IS NULL).
-- Idempotente.

ALTER TABLE public.direct_messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_sos(_active boolean, _lat double precision DEFAULT NULL, _lng double precision DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;

  IF _active THEN
    IF _lat IS NULL OR _lng IS NULL OR _lat NOT BETWEEN -90 AND 90 OR _lng NOT BETWEEN -180 AND 180 THEN
      RAISE EXCEPTION 'Posição inválida para o SOS';
    END IF;

    UPDATE public.profiles SET
      sos_prev_mode = CASE WHEN sos_active THEN sos_prev_mode ELSE location_sharing_mode::text END,
      location_sharing_mode = CASE
        WHEN location_sharing_mode = 'none'::public.location_sharing_mode THEN 'friends'::public.location_sharing_mode
        ELSE location_sharing_mode
      END,
      latitude = _lat,
      longitude = _lng,
      location_updated_at = now(),
      sos_since = CASE WHEN sos_active THEN sos_since ELSE now() END,
      sos_active = true
    WHERE id = _uid;
  ELSE
    UPDATE public.profiles SET
      sos_active = false,
      sos_since = NULL,
      location_sharing_mode = COALESCE(sos_prev_mode::public.location_sharing_mode, location_sharing_mode),
      latitude = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode::text) = 'none' THEN NULL ELSE latitude END,
      longitude = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode::text) = 'none' THEN NULL ELSE longitude END,
      location_updated_at = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode::text) = 'none' THEN NULL ELSE location_updated_at END,
      sos_prev_mode = NULL
    WHERE id = _uid;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_sos(boolean, double precision, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.edit_direct_message(_message_id uuid, _text text)
RETURNS public.direct_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _row public.direct_messages;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  IF _text IS NULL OR length(btrim(_text)) = 0 THEN RAISE EXCEPTION 'A mensagem não pode ficar vazia'; END IF;
  UPDATE public.direct_messages
     SET text = btrim(_text), edited_at = now()
   WHERE id = _message_id AND sender_id = _uid AND read_at IS NULL
  RETURNING * INTO _row;
  IF _row.id IS NULL THEN
    RAISE EXCEPTION 'Só dá para editar mensagens suas que ainda não foram lidas';
  END IF;
  RETURN _row;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_direct_message(_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _n integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Não autenticado'; END IF;
  DELETE FROM public.direct_messages
   WHERE id = _message_id AND sender_id = _uid AND read_at IS NULL;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN
    RAISE EXCEPTION 'Só dá para excluir mensagens suas que ainda não foram lidas';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.edit_direct_message(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_direct_message(uuid) TO authenticated;
