-- Posts com várias fotos e vídeos (carrossel estilo Instagram).
-- media = lista ordenada [{ "type": "image" | "video", "url": "..." }].
-- image_url / video_url continuam preenchidos com a 1ª foto / 1º vídeo, para
-- compatibilidade com versões antigas do app e telas que só leem esses campos.
-- Idempotente.

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS media jsonb;

DO $$ BEGIN
  ALTER TABLE public.community_posts
    ADD CONSTRAINT community_posts_media_check
    CHECK (media IS NULL OR (jsonb_typeof(media) = 'array' AND jsonb_array_length(media) <= 10));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
