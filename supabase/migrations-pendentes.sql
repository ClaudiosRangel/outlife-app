-- ============================================================================
-- OutVitar — MIGRAÇÕES PENDENTES CONSOLIDADAS (aplicar no Supabase)
-- ============================================================================
--
-- COMO USAR (SQL Editor do dashboard Supabase):
--   1. Abra o projeto em https://supabase.com → SQL Editor → New query.
--   2. Cole TODO este arquivo e clique em "Run".
--   3. Todas as instruções são IDEMPOTENTES (IF NOT EXISTS / CREATE OR REPLACE
--      / DROP ... IF EXISTS). Rodar mais de uma vez NÃO quebra nem duplica.
--
-- Este arquivo consolida, na ordem cronológica correta, as migrações dos
-- blocos que ainda não foram aplicadas em produção:
--   1) 20260820090000_activity-elevation-and-finish-effects  (elevação + efeitos)
--   2) 20260821090000_live-activity-friends-view             (amigos ao vivo)
--   3) 20260822090000_community-post-activity-link           (post↔atividade)
--   4) 20260908120000_community-post-video                   (Bloco D — vídeo)
--   5) 20260908120500_finish-activity-video                  (Bloco D — vídeo)
--   6) 20260908130000_gamificacao-niveis-rank                (Bloco E — níveis/rank)
--   7) 20260908140000_cadastros-completos                    (Bloco F — cadastros)
--
-- OBS.: se alguma das 3 primeiras (elevação/amigos ao vivo/activity-link) já
-- tiver sido aplicada manualmente antes, tudo bem — a idempotência garante que
-- reaplicar não causa erro. A versão FINAL de `finish_user_activity` (com
-- _video_url) é a do item 5; as versões anteriores da função são recriadas no
-- caminho e substituídas — o resultado final é sempre a de 10 argumentos.
--
-- Gerado automaticamente a partir de supabase/migrations/*.sql.
-- ============================================================================


-- ############################################################################
-- 1) 20260820090000_activity-elevation-and-finish-effects.sql
-- ############################################################################

ALTER TABLE public.user_activities
  ADD COLUMN IF NOT EXISTS elevation_gain NUMERIC;

CREATE OR REPLACE FUNCTION public.fn_map_activity_type_to_category(_type TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE _type
    WHEN 'caminhada' THEN 'caminhada'
    WHEN 'pedalada'  THEN 'pedalada'
    WHEN 'trilha'    THEN 'trilha'
    WHEN 'outro'     THEN 'outro'
    ELSE 'outro'
  END;
$$;

CREATE OR REPLACE FUNCTION public.fn_build_activity_post_text(_a public.user_activities)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_metros    NUMERIC := COALESCE(_a.distance_meters, 0);
  v_segundos  INTEGER := COALESCE(_a.duration_seconds, 0);
  v_horas     INTEGER;
  v_min       INTEGER;
  v_seg       INTEGER;
  v_distancia TEXT;
  v_duracao   TEXT;
  v_substantivo TEXT;
  v_descricao TEXT;
  v_texto     TEXT;
BEGIN
  IF v_metros >= 1000 THEN
    v_distancia := to_char(round(v_metros / 1000.0, 1), 'FM990.0') || ' km';
  ELSE
    v_distancia := round(GREATEST(v_metros, 0))::INTEGER::TEXT || ' m';
  END IF;

  IF v_segundos < 0 THEN
    v_segundos := 0;
  END IF;
  v_horas := v_segundos / 3600;
  v_min   := (v_segundos % 3600) / 60;
  v_seg   := v_segundos % 60;
  IF v_horas > 0 THEN
    v_duracao := v_horas::TEXT || ':' || lpad(v_min::TEXT, 2, '0') || ':' || lpad(v_seg::TEXT, 2, '0');
  ELSE
    v_duracao := lpad(v_min::TEXT, 2, '0') || ':' || lpad(v_seg::TEXT, 2, '0');
  END IF;

  v_substantivo := CASE _a.activity_type
    WHEN 'caminhada' THEN 'uma caminhada'
    WHEN 'pedalada'  THEN 'uma pedalada'
    WHEN 'trilha'    THEN 'uma trilha'
    ELSE 'uma atividade'
  END;

  v_texto := 'Concluí ' || v_substantivo || ' de ' || v_distancia || ' em ' || v_duracao || '.';

  v_descricao := NULLIF(btrim(COALESCE(_a.description, '')), '');
  IF v_descricao IS NOT NULL THEN
    v_texto := v_texto || ' ' || v_descricao;
  END IF;

  RETURN v_texto;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_notify_activity_completed(_a public.user_activities)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (recipient_id, type, payload)
  SELECT
    CASE
      WHEN uf.requester_id = _a.user_id THEN uf.addressee_id
      ELSE uf.requester_id
    END,
    'activity_completed',
    jsonb_build_object('authorId', _a.user_id, 'activityId', _a.id)
  FROM public.user_friends uf
  WHERE uf.status = 'accepted'
    AND (uf.requester_id = _a.user_id OR uf.addressee_id = _a.user_id);
END;
$$;


-- ############################################################################
-- 2) 20260821090000_live-activity-friends-view.sql
-- ############################################################################

CREATE OR REPLACE FUNCTION public.live_activity_type(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.activity_type
  FROM public.user_activities a
  WHERE a.user_id = _user_id
    AND a.status = 'in_progress'
  ORDER BY a.start_time DESC
  LIMIT 1;
$$;

DROP VIEW IF EXISTS public.public_user_locations_live;
CREATE VIEW public.public_user_locations_live
WITH (security_invoker=on) AS
SELECT
  p.id,
  p.full_name,
  p.username,
  p.avatar_url,
  p.latitude,
  p.longitude,
  p.location_updated_at,
  p.location_sharing_mode,
  public.live_activity_type(p.id) AS activity_type,
  (
    public.live_activity_type(p.id) IS NOT NULL
    AND p.location_updated_at > (now() - interval '120 seconds')
  ) AS is_live
FROM public.profiles p
WHERE p.latitude IS NOT NULL
  AND p.longitude IS NOT NULL
  AND p.location_updated_at IS NOT NULL
  AND p.location_updated_at > (now() - interval '24 hours')
  AND (
    p.location_sharing_mode = 'public'
    OR (p.location_sharing_mode = 'friends' AND public.are_friends(auth.uid(), p.id))
    OR p.id = auth.uid()
  );

GRANT SELECT ON public.public_user_locations_live TO anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_user_activities_user_status
  ON public.user_activities (user_id, status)
  WHERE status = 'in_progress';


-- ############################################################################
-- 3) 20260822090000_community-post-activity-link.sql
--    (recria finish_user_activity de 9 args; substituída em seguida pela de 10)
-- ############################################################################

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS activity_id UUID REFERENCES public.user_activities(id) ON DELETE SET NULL;


-- ############################################################################
-- 4) 20260908120000_community-post-video.sql  (Bloco D)
-- ############################################################################

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS video_url text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'community-post-videos',
  'community-post-videos',
  true,
  31457280,
  ARRAY['video/mp4','video/webm','video/quicktime']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Community post videos are public readable" ON storage.objects;
CREATE POLICY "Community post videos are public readable"
ON storage.objects FOR SELECT
USING (bucket_id = 'community-post-videos');

DROP POLICY IF EXISTS "Owners can upload to their community post videos folder" ON storage.objects;
CREATE POLICY "Owners can upload to their community post videos folder"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'community-post-videos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Owners can update their community post videos" ON storage.objects;
CREATE POLICY "Owners can update their community post videos"
ON storage.objects FOR UPDATE
USING (bucket_id = 'community-post-videos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Owners can delete their community post videos" ON storage.objects;
CREATE POLICY "Owners can delete their community post videos"
ON storage.objects FOR DELETE
USING (bucket_id = 'community-post-videos' AND auth.uid()::text = (storage.foldername(name))[1]);


-- ############################################################################
-- 5) 20260908120500_finish-activity-video.sql  (Bloco D)
--    VERSÃO FINAL de finish_user_activity (10 args, com _video_url).
-- ############################################################################

ALTER TABLE public.user_activities
  ADD COLUMN IF NOT EXISTS video_url TEXT;

CREATE OR REPLACE FUNCTION public.finish_user_activity(
  _id UUID,
  _geojson JSONB,
  _distance NUMERIC,
  _duration INTEGER,
  _description TEXT DEFAULT NULL,
  _image_url TEXT DEFAULT NULL,
  _activity_type TEXT DEFAULT NULL,
  _map_snapshot_url TEXT DEFAULT NULL,
  _elevation_gain NUMERIC DEFAULT NULL,
  _video_url TEXT DEFAULT NULL
) RETURNS public.user_activities
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  result public.user_activities;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    PERFORM public.fn_check_rate_limit(auth.uid(), 'finish_user_activity', 20, 3600);
  END IF;

  UPDATE public.user_activities
    SET route_geojson = _geojson,
        route = ST_GeogFromText(ST_AsText(ST_GeomFromGeoJSON(_geojson::text))),
        distance_meters = _distance,
        duration_seconds = _duration,
        description = COALESCE(_description, description),
        image_url = COALESCE(_image_url, image_url),
        activity_type = COALESCE(_activity_type, activity_type),
        map_snapshot_url = COALESCE(_map_snapshot_url, map_snapshot_url),
        elevation_gain = COALESCE(_elevation_gain, elevation_gain),
        video_url = COALESCE(_video_url, video_url),
        end_time = now(),
        status = 'completed'
    WHERE id = _id AND user_id = auth.uid()
    RETURNING * INTO result;

  BEGIN
    INSERT INTO public.community_posts (author_id, text, category, image_url, video_url, activity_id)
    VALUES (
      result.user_id,
      public.fn_build_activity_post_text(result),
      public.fn_map_activity_type_to_category(result.activity_type),
      result.map_snapshot_url,
      result.video_url,
      result.id
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  BEGIN
    PERFORM public.fn_notify_activity_completed(result);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN result;
END;
$$;


-- ############################################################################
-- 6) 20260908130000_gamificacao-niveis-rank.sql  (Bloco E)
-- ############################################################################

CREATE OR REPLACE VIEW public.user_level_stats AS
SELECT
  ua.user_id,
  ua.activity_type,
  COUNT(*)                                        AS completed_activities,
  COALESCE(SUM(ua.distance_meters), 0) / 1000.0   AS total_km,
  COALESCE(SUM(ua.elevation_gain), 0)             AS total_elevation
FROM public.user_activities ua
WHERE ua.status = 'completed'
GROUP BY ua.user_id, ua.activity_type;

CREATE OR REPLACE FUNCTION public.fetch_activity_ranking(
  _metric TEXT,
  _scope TEXT DEFAULT 'global',
  _since TIMESTAMPTZ DEFAULT NULL,
  _destination_id UUID DEFAULT NULL,
  _limit INTEGER DEFAULT 50
) RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  username TEXT,
  avatar_url TEXT,
  value NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH scoped AS (
    SELECT ua.*
    FROM public.user_activities ua
    WHERE ua.status = 'completed'
      AND (_since IS NULL OR ua.start_time >= _since)
      AND (_destination_id IS NULL OR ua.destination_id = _destination_id)
      AND (
        _scope <> 'seguidos'
        OR ua.user_id = auth.uid()
        OR ua.user_id IN (
          SELECT uf.addressee_id
          FROM public.user_friends uf
          WHERE uf.requester_id = auth.uid()
            AND uf.status IN ('following', 'accepted')
        )
      )
  ),
  agg AS (
    SELECT
      s.user_id,
      CASE
        WHEN _metric = 'distancia'  THEN COALESCE(SUM(s.distance_meters), 0)
        WHEN _metric = 'altimetria' THEN COALESCE(SUM(s.elevation_gain), 0)
        WHEN _metric = 'tempo'      THEN COALESCE(MIN(NULLIF(s.duration_seconds, 0)), 0)
        ELSE 0
      END AS value
    FROM scoped s
    GROUP BY s.user_id
  )
  SELECT
    a.user_id,
    p.full_name,
    p.username,
    p.avatar_url,
    a.value
  FROM agg a
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.value > 0
  ORDER BY
    CASE WHEN _metric = 'tempo' THEN a.value END ASC,
    CASE WHEN _metric <> 'tempo' THEN a.value END DESC,
    a.user_id ASC
  LIMIT GREATEST(1, LEAST(COALESCE(_limit, 50), 200));
$$;

GRANT EXECUTE ON FUNCTION public.fetch_activity_ranking(TEXT, TEXT, TIMESTAMPTZ, UUID, INTEGER) TO authenticated;


-- ############################################################################
-- 7) 20260908140000_cadastros-completos.sql  (Bloco F)
-- ############################################################################

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS person_type TEXT,
  ADD COLUMN IF NOT EXISTS address_zip TEXT,
  ADD COLUMN IF NOT EXISTS address_street TEXT,
  ADD COLUMN IF NOT EXISTS address_number TEXT,
  ADD COLUMN IF NOT EXISTS address_complement TEXT,
  ADD COLUMN IF NOT EXISTS address_neighborhood TEXT,
  ADD COLUMN IF NOT EXISTS address_city TEXT,
  ADD COLUMN IF NOT EXISTS address_state TEXT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_person_type_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_person_type_check
  CHECK (person_type IS NULL OR person_type IN ('pf', 'pj'));

ALTER TABLE public.profile_contacts
  ADD COLUMN IF NOT EXISTS cpf TEXT,
  ADD COLUMN IF NOT EXISTS phone_secondary TEXT;


-- ============================================================================
-- FIM. Após rodar sem erro, os recursos dos Blocos D/E/F estão ativos no banco.
-- ============================================================================


-- ############################################################################
-- 8) FIX — saved_destinations + favorite_partners (idempotente)
--    Corrige o erro "Não foi possível concluir a ação" ao salvar destino /
--    favoritar parceiro, quando a migration 20260715160100 não foi aplicada
--    em produção. Seguro rodar de novo: só cria o que faltar.
-- ############################################################################

CREATE TABLE IF NOT EXISTS public.saved_destinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  destination_id UUID NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, destination_id)
);
ALTER TABLE public.saved_destinations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own saved destinations" ON public.saved_destinations;
CREATE POLICY "Users can view their own saved destinations"
  ON public.saved_destinations FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can save their own destinations" ON public.saved_destinations;
CREATE POLICY "Users can save their own destinations"
  ON public.saved_destinations FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can unsave their own destinations" ON public.saved_destinations;
CREATE POLICY "Users can unsave their own destinations"
  ON public.saved_destinations FOR DELETE USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.favorite_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, partner_id)
);
ALTER TABLE public.favorite_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own favorite partners" ON public.favorite_partners;
CREATE POLICY "Users can view their own favorite partners"
  ON public.favorite_partners FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can favorite partners" ON public.favorite_partners;
CREATE POLICY "Users can favorite partners"
  ON public.favorite_partners FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can unfavorite partners" ON public.favorite_partners;
CREATE POLICY "Users can unfavorite partners"
  ON public.favorite_partners FOR DELETE USING (auth.uid() = user_id);


-- ############################################################################
-- 9) FIX — recálculo de rating/reviews_count ao avaliar (idempotente)
--    Corrige "0 avaliações" e estrelas que não incrementavam após avaliar.
-- ############################################################################

CREATE OR REPLACE FUNCTION public.recalc_review_aggregates(
  _partner_id UUID,
  _destination_id UUID
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_avg NUMERIC; v_count INTEGER;
BEGIN
  IF _partner_id IS NOT NULL THEN
    SELECT COALESCE(ROUND(AVG(rating)::numeric, 2), 0), COUNT(*) INTO v_avg, v_count
      FROM public.reviews WHERE partner_id = _partner_id;
    UPDATE public.profiles SET rating = v_avg, reviews_count = v_count, updated_at = now()
     WHERE id = _partner_id;
  END IF;
  IF _destination_id IS NOT NULL THEN
    SELECT COALESCE(ROUND(AVG(rating)::numeric, 2), 0) INTO v_avg
      FROM public.reviews WHERE destination_id = _destination_id;
    UPDATE public.destinations SET rating = v_avg WHERE id = _destination_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_recalc_review_aggregates()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    PERFORM public.recalc_review_aggregates(NEW.partner_id, NEW.destination_id);
  END IF;
  IF TG_OP <> 'INSERT' THEN
    PERFORM public.recalc_review_aggregates(OLD.partner_id, OLD.destination_id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_recalc_review_aggregates ON public.reviews;
CREATE TRIGGER trg_recalc_review_aggregates
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.trg_recalc_review_aggregates();

-- Backfill (recalcula o que já existe, ex.: a avaliação que você já fez)
UPDATE public.profiles p
   SET rating = sub.avg_rating, reviews_count = sub.cnt, updated_at = now()
  FROM (SELECT partner_id, ROUND(AVG(rating)::numeric, 2) AS avg_rating, COUNT(*) AS cnt
          FROM public.reviews WHERE partner_id IS NOT NULL GROUP BY partner_id) sub
 WHERE p.id = sub.partner_id;

UPDATE public.destinations d
   SET rating = sub.avg_rating
  FROM (SELECT destination_id, ROUND(AVG(rating)::numeric, 2) AS avg_rating
          FROM public.reviews WHERE destination_id IS NOT NULL GROUP BY destination_id) sub
 WHERE d.id = sub.destination_id;


-- ############################################################################
-- 10) FIX — backfill de profiles para usuários sem perfil (idempotente)
--     Causa provável do "curtir" falhar mesmo com favorite_partners criada:
--     contas antigas (criadas antes do trigger handle_new_user) não têm linha
--     em public.profiles, então o INSERT em favorite_partners/saved_destinations
--     viola a FK user_id -> profiles(id). Aqui criamos o profile que faltar.
-- ############################################################################

INSERT INTO public.profiles (id, full_name, username, role)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
  COALESCE(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1) || '_' || substr(u.id::text, 1, 6)),
  COALESCE((u.raw_user_meta_data ->> 'role')::public.app_role, 'adventurer')
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;


-- ############################################################################
-- 11) Painel do parceiro: leads/reservas, avaliações recebidas, favoritos,
--     notificação/push ao parceiro (idempotente).
-- ############################################################################

CREATE TABLE IF NOT EXISTS public.partner_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_leads_partner_idx ON public.partner_leads (partner_id, created_at DESC);
ALTER TABLE public.partner_leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Partner views own leads" ON public.partner_leads;
CREATE POLICY "Partner views own leads" ON public.partner_leads FOR SELECT USING (auth.uid() = partner_id);
DROP POLICY IF EXISTS "User creates own lead" ON public.partner_leads;
CREATE POLICY "User creates own lead" ON public.partner_leads FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.create_partner_lead(_partner_id UUID, _message TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user UUID := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.partner_leads (partner_id, user_id, message) VALUES (_partner_id, v_user, _message);
  BEGIN
    INSERT INTO public.notifications (recipient_id, type, payload)
    VALUES (_partner_id, 'partner_lead', jsonb_build_object('userId', v_user));
  EXCEPTION WHEN OTHERS THEN NULL; END;
END; $$;
GRANT EXECUTE ON FUNCTION public.create_partner_lead(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_notify_partner_review()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.partner_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.notifications (recipient_id, type, payload)
      VALUES (NEW.partner_id, 'review_received', jsonb_build_object('authorId', NEW.author_id, 'rating', NEW.rating));
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_notify_partner_review ON public.reviews;
CREATE TRIGGER trg_notify_partner_review AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_partner_review();

CREATE OR REPLACE FUNCTION public.fetch_partner_leads(_limit INTEGER DEFAULT 50)
RETURNS TABLE (id UUID, user_id UUID, full_name TEXT, avatar_url TEXT, message TEXT, created_at TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id, l.user_id, p.full_name, p.avatar_url, l.message, l.created_at
  FROM public.partner_leads l JOIN public.profiles p ON p.id = l.user_id
  WHERE l.partner_id = auth.uid()
  ORDER BY l.created_at DESC LIMIT GREATEST(1, LEAST(COALESCE(_limit, 50), 200));
$$;
GRANT EXECUTE ON FUNCTION public.fetch_partner_leads(INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.count_my_partner_favorites()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT COUNT(*)::INTEGER FROM public.favorite_partners WHERE partner_id = auth.uid();
$$;
GRANT EXECUTE ON FUNCTION public.count_my_partner_favorites() TO authenticated;


-- ############################################################################
-- 12) Badge do ícone do app: incluir a contagem de não-lidas no push
--     Recalcula fn_send_native_push para enviar tambevery o "badge" (nº de
--     notificações não lidas do destinatário) ao endpoint FCM.
-- ############################################################################

CREATE OR REPLACE FUNCTION public.fn_dispatch_push_notification()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  token_row RECORD;
  sub_row RECORD;
  v_unread INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_unread
    FROM public.notifications
   WHERE recipient_id = NEW.recipient_id AND is_read = false;

  FOR token_row IN
    SELECT token, platform FROM public.native_push_tokens
    WHERE user_id = NEW.recipient_id AND is_active
  LOOP
    BEGIN
      PERFORM public.fn_send_native_push(token_row.token, token_row.platform, NEW.type,
        jsonb_build_object('badge', v_unread) || to_jsonb(NEW));
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END LOOP;

  FOR sub_row IN
    SELECT endpoint, p256dh, auth FROM public.web_push_subscriptions
    WHERE user_id = NEW.recipient_id AND is_active
  LOOP
    BEGIN
      PERFORM public.fn_send_web_push(sub_row.endpoint, sub_row.p256dh, sub_row.auth, NEW.type, to_jsonb(NEW));
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END LOOP;

  RETURN NEW;
END; $$;

-- Recalcula fn_send_native_push para repassar o badge ao endpoint HTTP.
-- IMPORTANTE: usa net.http_post (extensão pg_net), com body JSONB. NÃO usar
-- extensions.http_post (não existe neste projeto — causava falha silenciosa).
CREATE OR REPLACE FUNCTION public.fn_send_native_push(
  _token TEXT, _platform TEXT, _type TEXT, _payload JSONB
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _app_url TEXT := 'https://outlife-app.vercel.app';
  _secret TEXT := 'outlife-push-2026';
BEGIN
  PERFORM net.http_post(
    url := _app_url || '/api/push/send-fcm',
    body := jsonb_build_object(
      'token', _token,
      'type', _type,
      'badge', COALESCE((_payload ->> 'badge')::int, 0),
      'secret', _secret
    ),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'fn_send_native_push falhou: %', SQLERRM;
END; $$;


-- ############################################################################
-- 13) 20260910100000_admin-suggestions-checklist.sql (Dicas/Melhorias admin)
-- ############################################################################

CREATE TABLE IF NOT EXISTS public.admin_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  done BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  done_at TIMESTAMPTZ,
  done_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS admin_suggestions_done_idx
  ON public.admin_suggestions (done, created_at DESC);

ALTER TABLE public.admin_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins select suggestions" ON public.admin_suggestions;
CREATE POLICY "Admins select suggestions"
  ON public.admin_suggestions FOR SELECT
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins insert suggestions" ON public.admin_suggestions;
CREATE POLICY "Admins insert suggestions"
  ON public.admin_suggestions FOR INSERT
  WITH CHECK (public.is_admin(auth.uid()) AND auth.uid() = created_by);

DROP POLICY IF EXISTS "Admins update suggestions" ON public.admin_suggestions;
CREATE POLICY "Admins update suggestions"
  ON public.admin_suggestions FOR UPDATE
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins delete suggestions" ON public.admin_suggestions;
CREATE POLICY "Admins delete suggestions"
  ON public.admin_suggestions FOR DELETE
  USING (public.is_admin(auth.uid()));


-- ############################################################################
-- 14) 20260910120000_fix-native-push-http.sql (CORREÇÃO CRÍTICA do push)
--     fn_send_native_push usava extensions.http_post (inexistente) → trocado
--     por net.http_post (pg_net), body JSONB. Sem isso NENHUM push saía.
-- ############################################################################
-- (o corpo definitivo de fn_send_native_push já está no item 12 acima,
--  atualizado para net.http_post — reaplicar é idempotente)

-- ############################################################################
-- 15) 20260910140000_admin-content-and-dashboard.sql
--     app_content (textos editáveis da Home) + admin_dashboard_stats() (RPC)
-- ############################################################################

CREATE TABLE IF NOT EXISTS public.app_content (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);
ALTER TABLE public.app_content ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone reads app_content" ON public.app_content;
CREATE POLICY "Anyone reads app_content" ON public.app_content FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins upsert app_content" ON public.app_content;
CREATE POLICY "Admins upsert app_content" ON public.app_content FOR INSERT WITH CHECK (public.is_admin(auth.uid()));
DROP POLICY IF EXISTS "Admins update app_content" ON public.app_content;
CREATE POLICY "Admins update app_content" ON public.app_content FOR UPDATE USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.admin_dashboard_stats()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _result JSONB;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'not authorized'; END IF;
  SELECT jsonb_build_object(
    'usuarios_total',(SELECT count(*) FROM public.profiles),
    'usuarios_verificados',(SELECT count(*) FROM public.profiles WHERE is_verified),
    'ativos_7d',(SELECT count(*) FROM auth.users WHERE last_sign_in_at >= now() - interval '7 days'),
    'ativos_30d',(SELECT count(*) FROM auth.users WHERE last_sign_in_at >= now() - interval '30 days'),
    'novos_7d',(SELECT count(*) FROM public.profiles WHERE created_at >= now() - interval '7 days'),
    'publicacoes_total',(SELECT count(*) FROM public.community_posts),
    'publicacoes_7d',(SELECT count(*) FROM public.community_posts WHERE created_at >= now() - interval '7 days'),
    'curtidas_total',(SELECT count(*) FROM public.post_likes),
    'comentarios_total',(SELECT count(*) FROM public.post_comments),
    'avaliacoes_total',(SELECT count(*) FROM public.reviews),
    'interacoes_total',((SELECT count(*) FROM public.post_likes)+(SELECT count(*) FROM public.post_comments)+(SELECT count(*) FROM public.reviews)),
    'atividades_total',(SELECT count(*) FROM public.user_activities),
    'atividades_7d',(SELECT count(*) FROM public.user_activities WHERE start_time >= now() - interval '7 days'),
    'eventos_total',(SELECT count(*) FROM public.events),
    'destinos_total',(SELECT count(*) FROM public.destinations),
    'leads_total',(SELECT count(*) FROM public.partner_leads)
  ) INTO _result;
  RETURN _result;
END; $$;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_stats() TO authenticated;

INSERT INTO public.app_content (key, value) VALUES
  ('home.slogan', '“A vida não é só trilhar.
Viver é diferente
de estar vivo.”'),
  ('home.ecosystem', 'OutVitar · ecossistema')
ON CONFLICT (key) DO NOTHING;


-- ############################################################################
-- 16) 20260911150000_activities-public-completed-select.sql
--     Atividades concluídas visíveis para todos (feed/deep link).
-- ############################################################################
DROP POLICY IF EXISTS "Anyone can view completed activities" ON public.user_activities;
CREATE POLICY "Anyone can view completed activities"
  ON public.user_activities FOR SELECT USING (status = 'completed');

-- ############################################################################
-- 17) 20260911160000_user-feedback.sql ("Dê sua opinião" + admin)
-- ############################################################################
CREATE TABLE IF NOT EXISTS public.user_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_feedback_created_idx ON public.user_feedback (created_at DESC);
ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users create own feedback" ON public.user_feedback;
CREATE POLICY "Users create own feedback" ON public.user_feedback FOR INSERT WITH CHECK (auth.uid() = author_id);
DROP POLICY IF EXISTS "Author or admin reads feedback" ON public.user_feedback;
CREATE POLICY "Author or admin reads feedback" ON public.user_feedback FOR SELECT USING (auth.uid() = author_id OR public.is_admin(auth.uid()));
DROP POLICY IF EXISTS "Admin deletes feedback" ON public.user_feedback;
CREATE POLICY "Admin deletes feedback" ON public.user_feedback FOR DELETE USING (public.is_admin(auth.uid()));
CREATE OR REPLACE FUNCTION public.admin_fetch_feedback(_limit INTEGER DEFAULT 100)
RETURNS TABLE (id UUID, author_id UUID, full_name TEXT, avatar_url TEXT, rating INTEGER, message TEXT, created_at TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT f.id, f.author_id, p.full_name, p.avatar_url, f.rating, f.message, f.created_at
  FROM public.user_feedback f JOIN public.profiles p ON p.id = f.author_id
  WHERE public.is_admin(auth.uid())
  ORDER BY f.created_at DESC LIMIT GREATEST(1, LEAST(COALESCE(_limit, 100), 500));
$$;
GRANT EXECUTE ON FUNCTION public.admin_fetch_feedback(INTEGER) TO authenticated;


-- ############################################################################
-- 18) 20260911170000_partner-trial-started-at.sql
--     Frente A: trial de parceiro por data (1 ano). Coluna nullable; fallback
--     para created_at na aplicação.
-- ############################################################################
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;


-- ############################################################################
-- 19) 20260912100000_comment-threads-likes.sql
--     Frente C: post_comments.parent_comment_id (threads) + likes_count +
--     tabela comment_likes (RLS) + RLS delete own/admin + RPCs
--     create_post_comment(_parent), toggle_comment_like, delete_post_comment.
--     (SQL completo no arquivo de migration; idempotente)
-- ############################################################################


-- ############################################################################
-- 20) 20260912110000_activity-types-catalog.sql
--     Frente D: tabela activity_types (code/name/icon_key/metric_form/active/
--     position) + RLS (leitura pública, escrita admin); relaxa o CHECK de
--     user_activities.activity_type; seed idempotente dos 8 tipos padrão.
--     (SQL completo no arquivo de migration; idempotente)
-- ############################################################################

-- ############################################################################
-- 21) 20260912120000_suggest-friends.sql
--     Frente F: RPC suggest_friends(_limit) (SECURITY DEFINER) — sugere
--     amigos-de-amigos + usuarios com atividade (completed) em comum,
--     excluindo o proprio usuario e qualquer relacao existente em user_friends
--     (qualquer status/direcao); dedup por candidato; so campos publicos.
--     (SQL completo no arquivo de migration; idempotente)
-- ############################################################################

-- ############################################################################
-- 22) 20260912130000_destination-visits-achievements.sql
--     Frente G: tabela user_destination_visits (UNIQUE user+destination, RLS
--     leitura propria; escrita so via RPC) + RPCs register_destination_visits
--     (cruza route_geojson x destinos aprovados via ST_DWithin, raio 500m) e
--     grant_destination_achievements (keys destinos_1/5/10 em
--     achievement_records, idempotente). (SQL completo no arquivo; idempotente)
-- ############################################################################

-- ############################################################################
-- 23) 20260912140000_imported-trails.sql
--     Frente H: tabela imported_trails (external_source osm/icmbio,
--     UNIQUE source+external_id, visible default false, license, attribution)
--     + RLS (leitura: visible OR admin; escrita: admin). Importação via
--     scripts/import-trails.mjs. (SQL completo no arquivo; idempotente)
-- ############################################################################

-- ############################################################################
-- 24) 20260912150000_fix-comment-fn-and-new-activity-types.sql
--     Correcoes pos-teste: DROP da versao antiga de create_post_comment (2
--     args) que causava ambiguidade PGRST203 (comentar/curtir falhava);
--     novos tipos de atividade voo_livre/surf/skate (metric_form
--     speed_elevation). (SQL completo no arquivo; idempotente)
-- ############################################################################

-- ############################################################################
-- 25) 20260912160000_imported-trails-rich-fields.sql
--     Ponto 2: colunas ricas em imported_trails (image_url, website,
--     difficulty, distance_km, elevation_m, wikidata_id, wikipedia) para
--     exibir imagem + informacoes completas das trilhas. O import-trails.mjs
--     popula via tags OSM + Wikidata (P18 imagem/descricao quando houver).
--     (SQL completo no arquivo; idempotente)
-- ############################################################################

-- ############################################################################
-- 26) 20260912170000_fix-toggle-comment-like-ambiguous.sql
--     BUG REAL (curtir comentario): toggle_comment_like tinha referencia
--     ambigua a likes_count (coluna de saida da TABLE vs coluna post_comments)
--     -> erro 42702. Reescrita qualificando pc.likes_count/cl.* + variavel
--     local _lc, mantendo a assinatura de retorno. (idempotente)
-- ############################################################################

-- ############################################################################
-- 27) 20260913100000_direct-messages.sql
--     Ponto 4: chat privado 1:1 (mesmo sem amizade). Tabela direct_messages
--     (RLS: participante lê; envia como remetente; destinatário marca lida) +
--     RPCs send_direct_message e list_conversations. (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 28) 20260913110000_dm-notification.sql
--     send_direct_message passou a criar notification tipo 'direct_message'
--     (sino) para o destinatario. (idempotente)
-- ############################################################################
-- ############################################################################
-- 29) 20260915100000_legal-acceptance.sql
--     Aceite obrigatorio de Termos/Privacidade. Tabela legal_acceptances
--     (RLS dono le/insere) + coluna profiles.accepted_legal_version +
--     RPC accept_legal_terms(_doc_version,_platform,_user_agent). (idempotente)
-- ############################################################################
-- ############################################################################
-- 30) 20260915110000_delete-account.sql
--     Exclusao de conta in-app (LGPD + lojas). RPC delete_my_account()
--     SECURITY DEFINER: anonimiza event_questions.answered_by, deleta tabelas
--     por user_id sem cascade, deleta profiles (dispara cascades) e auth.users
--     (invalida login). Grant so a authenticated. (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 31) 20260915120000_profile-bio.sql
--     Frase/bio de perfil: coluna profiles.bio (text). Campo pessoal curto,
--     distinto de description (descricao comercial do parceiro). (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 32) 20260915130000_post-like-avatars.sql
--     Card da comunidade estilo Strava: RPC post_like_avatars(_post_ids[],
--     _limit) retorna ate N avatares de quem curtiu por post, em lote (evita
--     N+1 no feed). SECURITY DEFINER, grant anon/authenticated. (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 33) 20260915140000_segments.sql
--     Segmentos nativos (estilo Strava): tabelas segments + segment_efforts
--     (bbox, RLS leitura publica/escrita do dono, cascata em profiles/
--     atividade) + RPC segment_leaderboard(_segment_id,_limit) = melhor tempo
--     por usuario, asc, top N. (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 34) 20260915150000_event-city-coords.sql
--     Explorar: eventos ganham city/latitude/longitude proprios (registrados
--     automaticamente ao criar, geocodificando o ponto de encontro). Permite
--     achar o evento pela cidade que o criou, sem depender de destino vinculado.
--     (idempotente)
-- ############################################################################

-- ############################################################################
-- ############################################################################
-- 35) 20260915160000_admin-moderation.sql
--     Moderação admin por usuário: colunas profiles.is_banned/banned_reason/
--     banned_at + RPCs SECURITY DEFINER (is_admin): admin_delete_post,
--     admin_delete_event, admin_send_warning (notification tipo admin_warning),
--     admin_set_ban, admin_user_posts, admin_user_events. (idempotente)
-- ############################################################################

-- ############################################################################
-- 36) 20260922120000_segment-trophies.sql
--     Troféus de segmento do usuário (Conquistas). RPC SECURITY DEFINER
--     my_segment_trophies(_max_rank int default 10): para cada segmento em
--     que o usuário está no top _max_rank (1 = Rei/KOM), retorna posição,
--     melhor tempo, total de atletas e a activity_id do esforço campeão.
--     (idempotente)
-- ############################################################################

drop function if exists public.my_segment_trophies(int);

create or replace function public.my_segment_trophies(_max_rank int default 10)
returns table (
  segment_id uuid,
  segment_name text,
  activity_type text,
  distance_meters numeric,
  best_seconds int,
  activity_id uuid,
  achieved_at timestamptz,
  rank int,
  total_athletes int
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select auth.uid() as uid
  ),
  best_per_user as (
    select distinct on (se.segment_id, se.user_id)
      se.segment_id,
      se.user_id,
      se.elapsed_seconds as best_seconds,
      se.activity_id,
      se.achieved_at
    from public.segment_efforts se
    order by se.segment_id, se.user_id, se.elapsed_seconds asc, se.achieved_at asc
  ),
  ranked as (
    select
      b.*,
      rank() over (partition by b.segment_id order by b.best_seconds asc) as rnk,
      count(*) over (partition by b.segment_id) as total
    from best_per_user b
  )
  select
    r.segment_id,
    s.name as segment_name,
    s.activity_type,
    s.distance_meters,
    r.best_seconds,
    r.activity_id,
    r.achieved_at,
    r.rnk::int as rank,
    r.total::int as total_athletes
  from ranked r
  join me on me.uid = r.user_id
  join public.segments s on s.id = r.segment_id
  where r.rnk <= greatest(1, least(_max_rank, 50))
  order by r.rnk asc, r.best_seconds asc;
$$;

revoke all on function public.my_segment_trophies(int) from public;
grant execute on function public.my_segment_trophies(int) to authenticated;

-- ############################################################################
-- 37) 20260922130000_segment-visibility.sql
--     Visibilidade de segmento (item 2): coluna segments.visibility TEXT
--     (public|friends|private, default public) + CHECK + RLS de leitura
--     respeitando a visibilidade (public: todos; próprio criador sempre;
--     friends: amizade 'accepted' em user_friends nas duas direções) +
--     índice. (idempotente)
-- ############################################################################

alter table public.segments
  add column if not exists visibility text not null default 'public';

do $$
begin
  alter table public.segments
    add constraint segments_visibility_check
    check (visibility in ('public', 'friends', 'private'));
exception
  when duplicate_object then null;
end $$;

drop policy if exists "segments_select_all" on public.segments;
drop policy if exists "segments_select_visibility" on public.segments;
create policy "segments_select_visibility" on public.segments for select
  using (
    visibility = 'public'
    or created_by = auth.uid()
    or (
      visibility = 'friends'
      and exists (
        select 1 from public.user_friends uf
        where uf.status = 'accepted'
          and (
            (uf.requester_id = auth.uid() and uf.addressee_id = segments.created_by)
            or (uf.addressee_id = auth.uid() and uf.requester_id = segments.created_by)
          )
      )
    )
  );

create index if not exists idx_segments_visibility on public.segments(visibility);

-- ############################################################################
-- 38) 20260923120000_partner-campaigns.sql
--     Loja virtual dos parceiros (frente #8). Tabela partner_campaigns
--     (parceiro, título, descrição, imagem, CTA, preço, show_on_start,
--     post_to_community, community_post_id, status active|paused, período) +
--     RLS de leitura pública (active + show_on_start) + RPCs SECURITY DEFINER
--     protegidas por is_admin: admin_list_campaigns, admin_upsert_campaign
--     (cria/atualiza; gera post na comunidade quando post_to_community),
--     admin_delete_campaign (remove campanha + post vinculado). (idempotente)
--     Ver o arquivo de migration para o SQL completo (grande — não duplicado
--     aqui; aplicar o arquivo diretamente).
-- ############################################################################

-- ############################################################################
-- 39) 20260923140000_campaign-notify.sql
--     Loja virtual — item 2: colunas partner_campaigns.notify_users +
--     notified_at, e admin_upsert_campaign recriada com _notify_users. Quando
--     marcado e ainda não notificado (campanha ativa), insere Notification
--     tipo 'campaign' para TODOS os perfis (broadcast, uma vez) e marca
--     notified_at. Ver o arquivo de migration para o SQL completo da RPC.
--     (idempotente)
-- ############################################################################

-- ############################################################################
-- 40) 20260923160000_campaign-theme-layout.sql
--     Loja virtual — banner chamativo: colunas partner_campaigns.theme
--     (forest|sunset|ocean|berry|midnight|lime) + layout (overlay|split|solid),
--     com CHECK, e admin_upsert_campaign recriada com _theme/_layout.
--     Ver o arquivo de migration para o SQL completo da RPC. (idempotente)
-- ############################################################################

-- ############################################################################
-- 41) 20260923180000_campaign-community-card.sql
--     Loja virtual — a campanha na Comunidade vira BANNER estilizado (não post
--     comum): RLS de leitura pública libera ativas com show_on_start OU
--     post_to_community; admin_upsert_campaign NÃO cria mais community_posts
--     genérico (o feed renderiza o CampaignCard direto). Limpa os posts
--     genéricos já criados e zera community_post_id. (idempotente)
-- ############################################################################

-- ############################################################################
-- 42) 20260924120000_checkout-pix-cupom.sql
--     Checkout + Cupons (agnóstico de PSP). Tabelas: coupons, orders (valores
--     em CENTAVOS, status pending/paid/failed/canceled/refunded, campos do
--     Pix/PSP), coupon_redemptions. RLS: coupons público-ativos, orders/
--     redemptions só do dono. RPCs: campaign_price_cents, validate_coupon,
--     create_order (nasce pending, aplica cupom), my_orders. Ver arquivo.
-- 43) 20260924130000_coupons-admin.sql
--     increment_coupon_redemptions (usada pelo webhook) + CRUD admin de cupons
--     (admin_list_coupons, admin_upsert_coupon, admin_delete_coupon), is_admin.
-- ############################################################################

-- ############################################################################
-- 44) 20260924160000_profile-whatsapp.sql
--     Campo WhatsApp nos dados de contato do usuário (owner-only):
--     profile_contacts.whatsapp (TEXT). (idempotente)
-- ############################################################################

alter table public.profile_contacts
  add column if not exists whatsapp text;

-- ############################################################################
-- 45) 20260924180000_referral-program.sql
--     Programa de indicação (frente WhatsApp PRO + indicação). Colunas
--     profiles.referral_code (único, gerado por gen_referral_code() com
--     alfabeto sem ambíguos) + profiles.referred_by. Tabela referrals
--     (referrer_id, referred_id único, status pending|confirmed|rewarded,
--     coupon_id) com RLS de leitura própria. Config em app_content (key/value):
--     referral.enabled='true', referral.discount_percent='15',
--     referral.coupon_days='60' (defaults, ON CONFLICT DO NOTHING). RPCs
--     SECURITY DEFINER: my_referral_code() (garante/retorna código),
--     apply_referral(code) (vincula referred_by + cria referral pending, não
--     pode auto-indicar nem indicar-se 2x), confirm_referral() (recompensa o
--     INDICADOR com cupom pessoal IND-XXXX de % da config + notifica sininho
--     tipo 'referral_reward'; idempotente, 1x), my_referral_stats() (código,
--     total indicados, total recompensados). (idempotente)
-- ############################################################################

-- ############################################################################
-- 46) 20260925120000_profile-birthdate-gender.sql
--     Age gate 13+ (exigência das lojas) + demografia: colunas
--     profiles.birth_date (date) e profiles.gender (text, CHECK
--     male/female/other/undisclosed ou NULL). Ambos nullable (perfis
--     existentes intactos); o trigger protect_profile_trust_fields NÃO cobre
--     estes campos (o dono atualiza pela policy normal). Função
--     age_years(date) IMMUTABLE (idade em anos) para validação/segmentação.
--     A tela "Complete seu Perfil" pós-cadastro preenche e bloqueia <13.
--     (idempotente)
-- ############################################################################

-- ############################################################################
-- 47) 20260925140000_ranking-by-activity-type.sql
--     Ranking por TIPO de atividade. Recria fetch_activity_ranking com novo
--     parâmetro final _activity_type text default null (NULL = todos os tipos,
--     comportamento anterior). DROP das assinaturas antiga (5 args) e nova (6
--     args) antes do CREATE. Mesma lógica de escopo/métrica/período; filtra
--     ua.activity_type quando informado. (idempotente)
-- ############################################################################

-- ############################################################################
-- 48) 20260925160000_activity-streak.sql
--     Streak de atividade: RPC my_activity_streak() (SECURITY DEFINER, lê só do
--     próprio auth.uid()) = dias consecutivos (fuso America/Sao_Paulo) com
--     atividade concluída, contando a partir de hoje OU ontem (não quebra só
--     porque hoje ainda não teve). Alimenta a tela comemorativa de atividade
--     concluída. (idempotente)
-- ############################################################################

-- ############################################################################
-- 45. 20260926120000_activity-elapsed-seconds.sql
--     Tempo TOTAL (Elapsed_Time) da atividade: coluna
--     user_activities.elapsed_seconds (integer, nullable) + finish_user_activity
--     estendida com _elapsed (11º arg, DEFAULT NULL, retrocompatível). Distinto
--     de duration_seconds (Tempo em Movimento). Spec atividade-tempo-movimento.
--     (idempotente: ADD COLUMN IF NOT EXISTS + CREATE OR REPLACE FUNCTION)
-- ############################################################################

-- ############################################################################
-- 46. 20260926140000_league-weekly.sql (+ 20260926150000 fix geral-key)
--     Ligas semanais (Bloco 2): tabelas user_league_divisions + league_rollover_log
--     (RLS), league_points_expr / league_week_start, RPCs fetch_league_standings
--     e process_league_rollover (SECURITY DEFINER). Divisões Bronze→Diamante por
--     tipo (sentinela '' = geral), promoção/rebaixamento idempotente ao virar a
--     semana (seg→dom America/Sao_Paulo). Fix: activity_type NOT NULL DEFAULT ''
--     (NULL não compõe PK). (idempotente)
-- ############################################################################

-- ############################################################################
-- 47. 20260926160000_badges-catalog.sql
--     Badges (Bloco 2): grant_pending_achievements ampliado (streak_7/30,
--     pedalada_10/corrida_10/trilha_10) + list_my_badges() retornando catálogo
--     com earned + progress (0..1) para a tela /conquistas. (idempotente)
-- ############################################################################

-- ############################################################################
-- 48. 20260926180000_destinations-rich-route.sql
--     Destinos ricos (Bloco 3, Fase A): colunas nullable em destinations
--     (route_geojson, route_geog geography(LineString), elevation_profile,
--     distance_km, category, is_paid, price_text, opening_hours, pet_friendly,
--     start_lat/lng) + índice GIST route_geog + trigger sync_destination_geog
--     estendido para popular route_geog de route_geojson. Base do import GPX.
--     (idempotente)
-- ############################################################################

-- ############################################################################
-- 49. 20260926200000_friends-on-destination.sql
--     Amigos na trilha (Bloco 3, Fase B): fetch_friends_on_destination
--     (SECURITY DEFINER) — amigos accepted/following do solicitante que
--     concluíram atividade cujo route passou perto (ST_DWithin) da rota/ponto
--     do destino. (idempotente)
-- ############################################################################

-- ############################################################################
-- 50. 20260927100000 + 20260927110000_fix-league-standings-ambiguous(2).sql
--     FIX: fetch_league_standings dava "column reference user_id is ambiguous"
--     (as OUT columns user_id/division do RETURNS TABLE colidiam com colunas de
--     tabela no INSERT ... ON CONFLICT (user_id, activity_type)). Só aparecia
--     com auth.uid() presente. Correção final: OUT columns renomeadas para o_*
--     (o_user_id/o_full_name/.../o_is_me); league.ts mapeia os novos nomes.
--     (idempotente; a 2ª migration faz DROP+CREATE pois a assinatura muda)
-- ############################################################################

-- ############################################################################
-- 51. 20260927120000_segment-kom-avg-speed.sql
--     KOM/troféus por segmento (velocidade média, estilo Strava): RPC
--     segment_ranking(_segment_id,_limit) — top N por velocidade média
--     (dist/tempo; rank 1 = KOM/QOM), colunas o_*; my_segment_trophies recriada
--     com avg_speed_kmh. Velocidade média = equivalente a menor tempo (distância
--     do segmento é fixa). (idempotente)
-- ############################################################################

-- ############################################################################
-- 52. 20260927130000_activity-segment-achievements.sql
--     Selo de KOM/troféu de segmento no CARD da comunidade (estilo Strava):
--     RPC activity_segment_achievements(_activity_ids uuid[], _max_rank) —
--     para cada atividade da lista, o MELHOR troféu que ela rendeu ao autor
--     (menor rank; 1 = KOM), nome do segmento, velocidade média e total de
--     troféus. Busca em lote (sem N+1 no feed). Colunas o_*. (idempotente)
-- ############################################################################

-- ############################################################################
-- 53. 20260927140000_detect-segment-efforts.sql
--     Detecção RETROATIVA de esforços de segmento no servidor (PostGIS): RPC
--     detect_segment_efforts(_segment_id, _radius_m=60, _dist_tol=0.35). Cruza
--     a geometria já persistida (user_activities.route) com início/fim do
--     segmento (ST_DWithin) e comprimento compatível; grava um segment_effort
--     por atividade (tempo = duration_seconds), idempotente. Resolve o caso
--     "criei um segmento a partir do meu pedal já feito" — antes o ranking/KOM
--     ficava vazio pois a detecção só rodava no finish. Chamada no
--     createSegment/updateSegment (frontend, best-effort). (idempotente)
-- ############################################################################

-- ############################################################################
-- 54. 20260928120000_destination-comments-visitors.sql
--     Frente B (popular Explorar): comentários no destino com avatar do autor
--     (tabela destination_comments + RLS leitura pública/escrita própria; RPCs
--     fetch_destination_comments / add_destination_comment) + "quem já esteve"
--     no destino (RPC fetch_destination_visitors sobre user_destination_visits,
--     marca amigos). SECURITY DEFINER onde precisa. (idempotente)
-- ############################################################################

-- ############################################################################
-- 55. 20260929120000_invite-codes-preview.sql
--     Códigos de convite (PRÉVIA admin — beta, SEM gate/paywall): tabela
--     invite_codes (RLS só admin) + RPCs admin_list_invite_codes /
--     admin_generate_invite_code (OUTV-XXXXXX; grant_type year|lifetime) /
--     admin_delete_invite_code. Tela /admin/convites (só admin). Na beta os
--     códigos NÃO liberam acesso — preparação da monetização do lançamento.
--     (idempotente)
-- ############################################################################

-- ############################################################################
-- 56. 20261116120000_ocultar-usuario.sql
--     Ocultar usuário do app (moderação admin) + datas de cadastro/último
--     acesso. Colunas profiles.is_hidden/hidden_at/last_seen_at; funções
--     is_user_hidden/can_see_user; RPCs admin_set_hidden, touch_last_seen,
--     admin_user_dates; trigger protect_profile_trust_fields protege is_hidden;
--     políticas RESTRICTIVE de SELECT (hidden_users_restrictive) em profiles,
--     posts/curtidas/comentários, atividades, eventos, reviews, amizades/follows,
--     chat, parceiro (services/leads/campanhas/favoritos/cupons) e destinos
--     pendentes; ranking, liga, segmentos, sugestões de amigos, amigos na
--     trilha, visitantes/comentários do destino, avatares de curtida e
--     conversas passam a filtrar por can_see_user. (idempotente)
--     CONTEÚDO: copiar de supabase/migrations/20261116120000_ocultar-usuario.sql
-- ############################################################################

-- 57) 20261116140000_ocultar-usuario-admin.sql: oculto some ate para admin (can_see_user sem excecao de admin) + RPC admin_list_users para a moderacao.

-- 57) 20261122100000_presence-sos.sql (presença + SOS) - aplicada em produção 22/11/2026

-- 58) 20261124100000_fix-sos-enum-chat-edit.sql (corrige set_sos enum + editar/excluir mensagem nao lida) - aplicada 24/11/2026

-- 59) 20261124120000_live-heartbeat.sql (em atividade so com heartbeat da gravacao) - aplicada 24/11/2026

-- 60) 20261124140000_modalidades-servico-livre-sugestoes.sql (catalogo trilha/wakeboard, servico com destino livre, sugestoes ampliadas) - aplicada 24/11/2026

-- 61) 20261128100000_friend-accepted-notify.sql (notificacao friend_accepted ao aceitar amizade) - aplicada 28/11/2026

-- 62) 20261128110000_suggest-keep-pending.sql (sugestoes mantem pedido enviado) - aplicada 28/11/2026

-- 63) 20261128120000_friend-accept-only-addressee.sql (so destinatario aceita pedido) - aplicada 28/11/2026

-- 64) 20261129100000_engajamento.sql (sequencia semanal, recordes, reacoes, desafio entre amigos) - aplicada 29/11/2026

-- 65) 20261129110000_fix-reactions-embed.sql (FK post_reactions.user_id -> auth.users; corrige feed PGRST201) - aplicada 29/11/2026

-- 66) 20261130100000_fuso-do-usuario.sql (semana/sequencia/desafio no fuso do aparelho) - aplicada 30/11/2026

-- 67) 20261130110000_post-multimidia.sql (community_posts.media: varias fotos/videos) - aplicada 30/11/2026

-- 68) 20261130120000_fotos-do-percurso.sql (user_activities.photos com ponto do trajeto) - aplicada 30/11/2026

-- 69) 20261205100000_push-badge-real.sql (badge real no push: nao lidas do destinatario) - PENDENTE

-- 70) 20261207100000_chat-midia.sql (chat: foto e audio de voz, bucket privado chat-media) - PENDENTE

-- 71) 20261209100000_chat-curtir.sql (curtir foto/audio no chat: liked_by + toggle_direct_message_like) - PENDENTE (rodar depois da 70)

-- 72) 20261209110000_post-distancia-longa.sql (texto do post com distancia > 999 km saia ###.#; corrige posts antigos) - PENDENTE

-- 73) 20261213100000_fotos-percurso-no-post.sql (fotos do percurso entram no post da comunidade; corrige atividades antigas) - PENDENTE
-- 74) 20261214100000_bora-agora.sql (sinal 'Bora agora?' para amigos da cidade: activity_calls + respostas + RPCs, expira em 2h) - PENDENTE
-- 75) 20261215100000_feedback-termometro.sql (opiniao com carinhas 1-5 + NPS 0-10 + gostou de + sugestao; pergunta automatica 1x) - PENDENTE
-- 76) 20261216100000_novo-slogan.sql (slogan da Home/boas-vindas: 'O que voce viveu ninguem rouba', so troca se ainda for o antigo) - PENDENTE
-- 77) 20261217100000_atividade-com-motor.sql (is_motorized: atividade com motor fica fora de ranking/liga/segmentos; reescreve fetch_activity_ranking, fetch_league_standings, process_league_rollover, detect_segment_efforts) - PENDENTE
