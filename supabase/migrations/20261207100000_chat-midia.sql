-- ============================================================================
-- Chat: envio de FOTO e ÁUDIO de voz.
-- - direct_messages ganha media_type ('image' | 'audio'), media_path (caminho
--   no Storage) e media_duration_ms (duração do áudio). Texto vira legenda
--   opcional ('' quando só mídia).
-- - Bucket PRIVADO 'chat-media': arquivo em <remetente>/<destinatário>/<id>.
--   Só os dois participantes leem (URL assinada); só o remetente envia/apaga.
-- - send_direct_media valida o caminho e notifica o destinatário.
-- - list_conversations mostra "📷 Foto" / "🎤 Áudio" na prévia.
-- Idempotente.
-- ============================================================================

ALTER TABLE public.direct_messages ADD COLUMN IF NOT EXISTS media_type text;
ALTER TABLE public.direct_messages ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.direct_messages ADD COLUMN IF NOT EXISTS media_duration_ms integer;

DO $$ BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_media_type_chk
    CHECK (media_type IS NULL OR media_type IN ('image', 'audio'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Bucket privado: imagens até 10 MB, áudio até 10 MB (≈ 5 min).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-media',
  'chat-media',
  false,
  10485760,
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'audio/webm', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/ogg', 'audio/x-m4a'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Leitura: remetente (pasta 1) ou destinatário (pasta 2).
DROP POLICY IF EXISTS "Chat media readable by participants" ON storage.objects;
CREATE POLICY "Chat media readable by participants"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'chat-media'
  AND (
    auth.uid()::text = (storage.foldername(name))[1]
    OR auth.uid()::text = (storage.foldername(name))[2]
  )
);

-- Envio: só na própria pasta de remetente.
DROP POLICY IF EXISTS "Chat media upload by sender" ON storage.objects;
CREATE POLICY "Chat media upload by sender"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'chat-media' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Apagar: só o remetente (ao excluir a mensagem).
DROP POLICY IF EXISTS "Chat media delete by sender" ON storage.objects;
CREATE POLICY "Chat media delete by sender"
ON storage.objects FOR DELETE
USING (bucket_id = 'chat-media' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Envio de mensagem com mídia.
CREATE OR REPLACE FUNCTION public.send_direct_media(
  _recipient_id uuid,
  _media_type text,
  _media_path text,
  _duration_ms integer DEFAULT NULL,
  _caption text DEFAULT ''
)
RETURNS public.direct_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.direct_messages;
  _sender_name text;
  _label text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _recipient_id IS NULL OR _recipient_id = _uid THEN
    RAISE EXCEPTION 'invalid recipient';
  END IF;
  IF _media_type NOT IN ('image', 'audio') THEN RAISE EXCEPTION 'invalid media type'; END IF;
  -- O arquivo precisa estar na pasta remetente/destinatário desta conversa.
  IF _media_path IS NULL OR _media_path NOT LIKE (_uid::text || '/' || _recipient_id::text || '/%') THEN
    RAISE EXCEPTION 'invalid media path';
  END IF;

  INSERT INTO public.direct_messages (sender_id, recipient_id, text, media_type, media_path, media_duration_ms)
  VALUES (_uid, _recipient_id, btrim(COALESCE(_caption, '')), _media_type, _media_path,
          CASE WHEN _media_type = 'audio' THEN GREATEST(COALESCE(_duration_ms, 0), 0) END)
  RETURNING * INTO _row;

  _label := CASE WHEN _media_type = 'image' THEN '📷 Foto' ELSE '🎤 Áudio' END;
  BEGIN
    SELECT full_name INTO _sender_name FROM public.profiles WHERE id = _uid;
    INSERT INTO public.notifications (recipient_id, type, payload, is_read)
    VALUES (
      _recipient_id,
      'direct_message',
      jsonb_build_object(
        'sender_id', _uid,
        'sender_name', COALESCE(_sender_name, 'Alguém'),
        'preview', _label
      ),
      false
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a mensagem já foi gravada
  END;
  RETURN _row;
END;
$function$;
REVOKE ALL ON FUNCTION public.send_direct_media(uuid, text, text, integer, text) FROM public;
GRANT EXECUTE ON FUNCTION public.send_direct_media(uuid, text, text, integer, text) TO authenticated;

-- Conversas: prévia "📷 Foto"/"🎤 Áudio" quando a última mensagem é mídia
-- (mantém o filtro de usuário oculto).
CREATE OR REPLACE FUNCTION public.list_conversations()
RETURNS TABLE (
  other_id uuid,
  full_name text,
  username text,
  avatar_url text,
  last_text text,
  last_at timestamptz,
  unread integer
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  RETURN QUERY
  WITH msgs AS (
    SELECT
      CASE WHEN dm.sender_id = _uid THEN dm.recipient_id ELSE dm.sender_id END AS other,
      CASE
        WHEN dm.media_type = 'image' AND COALESCE(dm.text, '') = '' THEN '📷 Foto'
        WHEN dm.media_type = 'image' THEN '📷 ' || dm.text
        WHEN dm.media_type = 'audio' THEN '🎤 Áudio'
        ELSE dm.text
      END AS text,
      dm.created_at, dm.read_at, dm.recipient_id
    FROM public.direct_messages dm
    WHERE dm.sender_id = _uid OR dm.recipient_id = _uid
  ),
  ranked AS (
    SELECT msgs.other, msgs.text, msgs.created_at,
           ROW_NUMBER() OVER (PARTITION BY msgs.other ORDER BY msgs.created_at DESC) AS rn
    FROM msgs
  ),
  unread AS (
    SELECT msgs.other, COUNT(*)::int AS cnt
    FROM msgs
    WHERE msgs.recipient_id = _uid AND msgs.read_at IS NULL
    GROUP BY msgs.other
  )
  SELECT r.other, p.full_name, p.username, p.avatar_url, r.text, r.created_at,
         COALESCE(u.cnt, 0)
  FROM ranked r
  JOIN public.profiles p ON p.id = r.other
  LEFT JOIN unread u ON u.other = r.other
  WHERE r.rn = 1
    AND public.can_see_user(r.other)
  ORDER BY r.created_at DESC;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.list_conversations() TO authenticated;
