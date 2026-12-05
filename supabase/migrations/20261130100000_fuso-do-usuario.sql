-- Semana do desafio, sequência de semanas e dias seguidos passam a usar o fuso
-- do aparelho (_tz, ex.: 'Europe/Lisbon'), não mais fixo em Brasília. Fuso
-- inválido ou ausente cai em 'America/Sao_Paulo'. As versões antigas (sem _tz)
-- são removidas para não haver ambiguidade de assinatura. Idempotente.

CREATE OR REPLACE FUNCTION public.safe_tz(_tz text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN _tz IS NOT NULL AND EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = _tz) THEN _tz
    ELSE 'America/Sao_Paulo'
  END;
$$;
GRANT EXECUTE ON FUNCTION public.safe_tz(text) TO authenticated, anon;

-- ---------- sequência de semanas ----------
DROP FUNCTION IF EXISTS public.my_week_streak();
CREATE OR REPLACE FUNCTION public.my_week_streak(_tz text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _zone text := public.safe_tz(_tz);
  _this_week date := date_trunc('week', (now() at time zone _zone))::date;
  _cursor date;
  _weeks int := 0;
  _this_count int := 0;
  _has boolean;
BEGIN
  IF _uid IS NULL THEN RETURN jsonb_build_object('weeks', 0, 'this_week', 0, 'at_risk', false); END IF;

  SELECT count(*) INTO _this_count
  FROM public.user_activities ua
  WHERE ua.user_id = _uid AND ua.status = 'completed'
    AND date_trunc('week', ua.start_time at time zone _zone)::date = _this_week;

  _cursor := CASE WHEN _this_count > 0 THEN _this_week ELSE _this_week - 7 END;
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.user_activities ua
      WHERE ua.user_id = _uid AND ua.status = 'completed'
        AND date_trunc('week', ua.start_time at time zone _zone)::date = _cursor
    ) INTO _has;
    EXIT WHEN NOT _has;
    _weeks := _weeks + 1;
    _cursor := _cursor - 7;
    EXIT WHEN _weeks > 520;
  END LOOP;

  RETURN jsonb_build_object('weeks', _weeks, 'this_week', _this_count, 'at_risk', _this_count = 0 AND _weeks > 0);
END;
$$;
REVOKE ALL ON FUNCTION public.my_week_streak(text) FROM public;
GRANT EXECUTE ON FUNCTION public.my_week_streak(text) TO authenticated;

-- ---------- dias seguidos ----------
DROP FUNCTION IF EXISTS public.my_activity_streak();
CREATE OR REPLACE FUNCTION public.my_activity_streak(_tz text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _zone text := public.safe_tz(_tz);
  _today date := (now() at time zone _zone)::date;
  _streak int := 0;
  _cursor date;
  _has boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 0; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.user_activities ua
    WHERE ua.user_id = auth.uid() AND ua.status = 'completed'
      AND (ua.start_time at time zone _zone)::date = _today
  ) INTO _has;
  IF _has THEN
    _cursor := _today;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.user_activities ua
      WHERE ua.user_id = auth.uid() AND ua.status = 'completed'
        AND (ua.start_time at time zone _zone)::date = _today - 1
    ) INTO _has;
    IF NOT _has THEN RETURN 0; END IF;
    _cursor := _today - 1;
  END IF;
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.user_activities ua
      WHERE ua.user_id = auth.uid() AND ua.status = 'completed'
        AND (ua.start_time at time zone _zone)::date = _cursor
    ) INTO _has;
    EXIT WHEN NOT _has;
    _streak := _streak + 1;
    _cursor := _cursor - 1;
    EXIT WHEN _streak > 1830;
  END LOOP;
  RETURN _streak;
END;
$$;
REVOKE ALL ON FUNCTION public.my_activity_streak(text) FROM public;
GRANT EXECUTE ON FUNCTION public.my_activity_streak(text) TO authenticated;

-- ---------- desafio da semana ----------
DROP FUNCTION IF EXISTS public.friends_week_challenge(integer);
CREATE OR REPLACE FUNCTION public.friends_week_challenge(_week_offset integer DEFAULT 0, _tz text DEFAULT NULL)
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
  _zone text := public.safe_tz(_tz);
  _start timestamptz;
  _end timestamptz;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  _start := (date_trunc('week', now() at time zone _zone)
             + make_interval(days => 7 * LEAST(GREATEST(_week_offset, -52), 0))) at time zone _zone;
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
REVOKE ALL ON FUNCTION public.friends_week_challenge(integer, text) FROM public;
GRANT EXECUTE ON FUNCTION public.friends_week_challenge(integer, text) TO authenticated;
