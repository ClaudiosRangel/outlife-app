-- Fotos tiradas durante a gravação, com o ponto do trajeto onde foram feitas.
-- photos = [{ "url": "...", "lat": -22.5, "lng": -43.2, "ts": 1732900000000 }]
-- Aparecem no mapa da atividade e no vídeo do percurso. Idempotente.

ALTER TABLE public.user_activities ADD COLUMN IF NOT EXISTS photos jsonb;

DO $$ BEGIN
  ALTER TABLE public.user_activities
    ADD CONSTRAINT user_activities_photos_check
    CHECK (photos IS NULL OR (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 30));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
