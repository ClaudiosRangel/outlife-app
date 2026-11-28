-- Engajamento: sequência de semanas ativas, recordes pessoais, reações nas
-- publicações e desafio semanal entre amigos. Semana = segunda a domingo,
-- horário de Brasília. Tudo idempotente.

-- ============ 1) Sequência de semanas ativas ============
-- Conta semanas seguidas com pelo menos 1 atividade concluída. Se a semana
-- atual ainda não tem atividade, a sequência da semana passada continua
-- valendo até o domingo (at_risk = true).
CREATE OR REPLACE FUNCTION public.my_week_streak()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _this_week date := date_trunc('week', (now() at time zone 'America/Sao_Paulo'))::date;
  _cursor date;
  _weeks int := 0;
  _this_count int := 0;
  _has boolean;
BEGIN
  IF _uid IS NULL THEN RETURN jsonb_build_object('weeks', 0, 'this_week', 0, 'at_risk', false); END IF;

  SELECT count(*) INTO _this_count
  FROM public.user_activities ua
  WHERE ua.user_id = _uid AND ua.status = 'completed'
    AND date_trunc('week', ua.start_time at time zone 'America/Sao_Paulo')::date = _this_week;

  _cursor := CASE WHEN _this_count > 0 THEN _this_week ELSE _this_week - 7 END;
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.user_activities ua
      WHERE ua.user_id = _uid AND ua.status = 'completed'
        AND date_trunc('week', ua.start_time at time zone 'America/Sao_Paulo')::date = _cursor
    ) INTO _has;
    EXIT WHEN NOT _has;
    _weeks := _weeks + 1;
    _cursor := _cursor - 7;
    EXIT WHEN _weeks > 520;
  END LOOP;

  RETURN jsonb_build_object(
    'weeks', _weeks,
    'this_week', _this_count,
    'at_risk', _this_count = 0 AND _weeks > 0
  );
END;
$$;
REVOKE ALL ON FUNCTION public.my_week_streak() FROM public;
GRANT EXECUTE ON FUNCTION public.my_week_streak() TO authenticated;

-- ============ 2) Recordes pessoais de uma atividade ============
-- Compara com as outras atividades concluídas DA MESMA modalidade do próprio
-- usuário. Só responde para o dono da atividade.
CREATE OR REPLACE FUNCTION public.activity_personal_records(_activity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _a public.user_activities;
  _prev_count int;
  _max_dist numeric;
  _max_elev numeric;
  _max_dur numeric;
  _max_speed numeric;
  _speed numeric;
BEGIN
  SELECT * INTO _a FROM public.user_activities WHERE id = _activity_id;
  IF _uid IS NULL OR _a.id IS NULL OR _a.user_id <> _uid THEN RETURN '{}'::jsonb; END IF;

  SELECT count(*),
         max(distance_meters),
         max(elevation_gain),
         max(duration_seconds),
         max(CASE WHEN duration_seconds >= 60 AND distance_meters >= 100
                  THEN distance_meters / duration_seconds END)
    INTO _prev_count, _max_dist, _max_elev, _max_dur, _max_speed
  FROM public.user_activities
  WHERE user_id = _uid AND status = 'completed' AND id <> _a.id
    AND activity_type IS NOT DISTINCT FROM _a.activity_type;

  _speed := CASE WHEN coalesce(_a.duration_seconds, 0) >= 60 AND coalesce(_a.distance_meters, 0) >= 100
                 THEN _a.distance_meters / _a.duration_seconds END;

  RETURN jsonb_build_object(
    'first_of_type', _prev_count = 0,
    'previous_count', _prev_count,
    'longest_distance', _prev_count > 0 AND coalesce(_a.distance_meters, 0) >= 100 AND _a.distance_meters > coalesce(_max_dist, 0),
    'biggest_climb', _prev_count > 0 AND coalesce(_a.elevation_gain, 0) >= 10 AND _a.elevation_gain > coalesce(_max_elev, 0),
    'longest_time', _prev_count > 0 AND coalesce(_a.duration_seconds, 0) >= 300 AND _a.duration_seconds > coalesce(_max_dur, 0),
    'fastest', _prev_count > 0 AND _speed IS NOT NULL AND _speed > coalesce(_max_speed, 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.activity_personal_records(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.activity_personal_records(uuid) TO authenticated;

-- ============ 3) Reações nas publicações ============
CREATE TABLE IF NOT EXISTS public.post_reactions (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id, emoji)
);
DO $$ BEGIN
  ALTER TABLE public.post_reactions
    ADD CONSTRAINT post_reactions_emoji_check CHECK (emoji IN ('fire', 'strong', 'clap', 'mountain'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS post_reactions_post_idx ON public.post_reactions (post_id);

ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read reactions" ON public.post_reactions;
CREATE POLICY "read reactions" ON public.post_reactions FOR SELECT
  USING (auth.uid() IS NOT NULL AND public.can_see_user(user_id));
DROP POLICY IF EXISTS "add own reaction" ON public.post_reactions;
CREATE POLICY "add own reaction" ON public.post_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "remove own reaction" ON public.post_reactions;
CREATE POLICY "remove own reaction" ON public.post_reactions FOR DELETE
  USING (auth.uid() = user_id);

-- Contagem por publicação + se eu reagi (em lote).
CREATE OR REPLACE FUNCTION public.post_reaction_summary(_post_ids uuid[])
RETURNS TABLE (post_id uuid, emoji text, total integer, mine boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.post_id, r.emoji, count(*)::int, bool_or(r.user_id = auth.uid())
  FROM public.post_reactions r
  WHERE r.post_id = ANY(_post_ids) AND public.can_see_user(r.user_id)
  GROUP BY r.post_id, r.emoji;
$$;
GRANT EXECUTE ON FUNCTION public.post_reaction_summary(uuid[]) TO authenticated;

-- Avisa o autor (uma vez por pessoa/emoji; nunca o próprio autor).
CREATE OR REPLACE FUNCTION public.notify_on_post_reaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _author uuid;
BEGIN
  SELECT author_id INTO _author FROM public.community_posts WHERE id = NEW.post_id;
  IF _author IS NOT NULL AND _author <> NEW.user_id THEN
    INSERT INTO public.notifications (recipient_id, type, payload)
    VALUES (_author, 'post_reaction',
            jsonb_build_object('reactorId', NEW.user_id, 'postId', NEW.post_id, 'emoji', NEW.emoji));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_on_post_reaction ON public.post_reactions;
CREATE TRIGGER trg_notify_on_post_reaction
  AFTER INSERT ON public.post_reactions
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_post_reaction();

-- ============ 4) Desafio da semana entre amigos ============
-- Placar de km da semana (0 = atual, -1 = passada) entre mim e meus amigos.
CREATE OR REPLACE FUNCTION public.friends_week_challenge(_week_offset integer DEFAULT 0)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  km numeric,
  activities integer,
  place integer,
  is_me boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _start timestamptz;
  _end timestamptz;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  _start := (date_trunc('week', now() at time zone 'America/Sao_Paulo')
             + make_interval(days => 7 * LEAST(GREATEST(_week_offset, -52), 0))) at time zone 'America/Sao_Paulo';
  _end := _start + interval '7 days';
  RETURN QUERY
  WITH people AS (
    SELECT _uid AS id
    UNION
    SELECT CASE WHEN f.requester_id = _uid THEN f.addressee_id ELSE f.requester_id END
    FROM public.user_friends f
    WHERE f.status = 'accepted' AND (f.requester_id = _uid OR f.addressee_id = _uid)
  ),
  totals AS (
    SELECT pe.id,
           coalesce(sum(ua.distance_meters), 0) / 1000.0 AS km,
           count(ua.id)::int AS n
    FROM people pe
    LEFT JOIN public.user_activities ua
      ON ua.user_id = pe.id AND ua.status = 'completed'
     AND ua.start_time >= _start AND ua.start_time < _end
    GROUP BY pe.id
  )
  SELECT p.id, p.full_name, p.username, p.avatar_url,
         round(t.km::numeric, 2), t.n,
         (rank() OVER (ORDER BY t.km DESC))::int,
         p.id = _uid
  FROM totals t
  JOIN public.profiles p ON p.id = t.id
  WHERE public.can_see_user(p.id)
  ORDER BY t.km DESC, p.full_name ASC NULLS LAST;
END;
$$;
REVOKE ALL ON FUNCTION public.friends_week_challenge(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.friends_week_challenge(integer) TO authenticated;
