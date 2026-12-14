-- "Bora agora?" — sinal para amigos: "quem topa fazer uma atividade agora?"
--
-- 1) activity_calls: o sinal (modalidade, quando, local, recado), expira em 2h.
--    Um sinal ativo por usuário (criar um novo encerra o anterior).
-- 2) activity_call_responses: respostas dos amigos ('going' = Eu vou, 'not' = Hoje não).
-- 3) RPCs (SECURITY DEFINER; tabelas sem policy de escrita, só leitura):
--    create_activity_call, respond_activity_call, end_activity_call,
--    list_active_friend_calls.
-- Público: SÓ amigos aceitos "na mesma cidade" do remetente:
--    - cidade do perfil (profiles.location, parte antes da vírgula) igual; OU
--    - última posição conhecida do amigo a até 50 km do local do sinal; OU
--    - amigo sem cidade e sem posição (não dá para saber: recebe).
-- Notificações: 'bora_agora' (para os amigos) e 'bora_agora_going' (para o remetente).
-- Idempotente.

CREATE TABLE IF NOT EXISTS public.activity_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_type text NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  note text,
  lat double precision,
  lng double precision,
  destination_id uuid,
  place_name text,
  city text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  ended_at timestamptz,
  CONSTRAINT activity_calls_note_len CHECK (note IS NULL OR char_length(note) <= 140)
);
CREATE INDEX IF NOT EXISTS activity_calls_user_idx ON public.activity_calls(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_calls_active_idx ON public.activity_calls(expires_at) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS public.activity_call_responses (
  call_id uuid NOT NULL REFERENCES public.activity_calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (call_id, user_id),
  CONSTRAINT activity_call_responses_answer CHECK (answer IN ('going', 'not'))
);

ALTER TABLE public.activity_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_call_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_calls_select ON public.activity_calls;
CREATE POLICY activity_calls_select ON public.activity_calls
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.are_friends(auth.uid(), user_id));

DROP POLICY IF EXISTS activity_call_responses_select ON public.activity_call_responses;
CREATE POLICY activity_call_responses_select ON public.activity_call_responses
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.activity_calls c
      WHERE c.id = call_id
        AND (c.user_id = auth.uid() OR public.are_friends(auth.uid(), c.user_id))
    )
  );

GRANT SELECT ON public.activity_calls TO authenticated;
GRANT SELECT ON public.activity_call_responses TO authenticated;

-- Normaliza a cidade: parte antes da vírgula/traço, minúscula, sem acento comum.
CREATE OR REPLACE FUNCTION public.normalize_city(_s text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(
    translate(
      lower(trim(split_part(split_part(COALESCE(_s, ''), ',', 1), ' - ', 1))),
      'áàâãäéèêëíìîïóòôõöúùûüç',
      'aaaaaeeeeiiiiooooouuuuc'
    ),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION public.create_activity_call(
  _activity_type text,
  _starts_in_minutes integer DEFAULT 0,
  _lat double precision DEFAULT NULL,
  _lng double precision DEFAULT NULL,
  _note text DEFAULT NULL,
  _destination_id uuid DEFAULT NULL,
  _place_name text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _name text;
  _city text;
  _id uuid;
  _starts timestamptz;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;
  IF _activity_type IS NULL OR char_length(trim(_activity_type)) = 0 THEN
    RAISE EXCEPTION 'Informe a modalidade';
  END IF;
  IF _lat IS NOT NULL AND (_lat NOT BETWEEN -90 AND 90 OR _lng IS NULL OR _lng NOT BETWEEN -180 AND 180) THEN
    RAISE EXCEPTION 'Posição inválida';
  END IF;
  _starts := now() + make_interval(mins => GREATEST(0, LEAST(COALESCE(_starts_in_minutes, 0), 120)));

  SELECT COALESCE(full_name, username, 'Um amigo'), location
    INTO _name, _city
  FROM public.profiles WHERE id = _uid;

  -- Um sinal ativo por usuário.
  UPDATE public.activity_calls SET ended_at = now()
  WHERE user_id = _uid AND ended_at IS NULL AND expires_at > now();

  INSERT INTO public.activity_calls (user_id, activity_type, starts_at, note, lat, lng, destination_id, place_name, city, expires_at)
  VALUES (
    _uid,
    left(trim(_activity_type), 40),
    _starts,
    NULLIF(left(trim(COALESCE(_note, '')), 140), ''),
    _lat, _lng,
    _destination_id,
    NULLIF(left(trim(COALESCE(_place_name, '')), 120), ''),
    _city,
    _starts + interval '2 hours'
  )
  RETURNING id INTO _id;

  INSERT INTO public.notifications (recipient_id, type, payload)
  SELECT fr.friend_id,
         'bora_agora',
         jsonb_build_object(
           'callId', _id, 'userId', _uid, 'name', _name,
           'activityType', left(trim(_activity_type), 40),
           'startsAt', _starts, 'note', NULLIF(left(trim(COALESCE(_note, '')), 140), ''),
           'placeName', NULLIF(left(trim(COALESCE(_place_name, '')), 120), '')
         )
  FROM (
    SELECT CASE WHEN f.requester_id = _uid THEN f.addressee_id ELSE f.requester_id END AS friend_id
    FROM public.user_friends f
    WHERE f.status = 'accepted' AND (f.requester_id = _uid OR f.addressee_id = _uid)
  ) fr
  JOIN public.profiles p ON p.id = fr.friend_id
  WHERE
    (public.normalize_city(_city) IS NOT NULL AND public.normalize_city(p.location) = public.normalize_city(_city))
    OR (
      _lat IS NOT NULL AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL
      AND 2 * 6371 * asin(sqrt(
            power(sin(radians(p.latitude - _lat) / 2), 2)
            + cos(radians(_lat)) * cos(radians(p.latitude)) * power(sin(radians(p.longitude - _lng) / 2), 2)
          )) <= 50
    )
    OR (public.normalize_city(p.location) IS NULL AND (p.latitude IS NULL OR p.longitude IS NULL));

  RETURN _id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_activity_call(_call_id uuid, _answer text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _owner uuid;
  _type text;
  _name text;
  _prev text;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;
  IF _answer NOT IN ('going', 'not') THEN
    RAISE EXCEPTION 'Resposta inválida';
  END IF;
  SELECT user_id, activity_type INTO _owner, _type
  FROM public.activity_calls
  WHERE id = _call_id AND ended_at IS NULL AND expires_at > now();
  IF _owner IS NULL THEN
    RAISE EXCEPTION 'Esse convite já terminou';
  END IF;
  IF _owner = _uid OR NOT public.are_friends(_uid, _owner) THEN
    RAISE EXCEPTION 'Sem permissão';
  END IF;

  SELECT answer INTO _prev FROM public.activity_call_responses WHERE call_id = _call_id AND user_id = _uid;

  INSERT INTO public.activity_call_responses (call_id, user_id, answer)
  VALUES (_call_id, _uid, _answer)
  ON CONFLICT (call_id, user_id) DO UPDATE SET answer = EXCLUDED.answer, updated_at = now();

  IF _answer = 'going' AND _prev IS DISTINCT FROM 'going' THEN
    SELECT COALESCE(full_name, username, 'Um amigo') INTO _name FROM public.profiles WHERE id = _uid;
    INSERT INTO public.notifications (recipient_id, type, payload)
    VALUES (_owner, 'bora_agora_going',
            jsonb_build_object('callId', _call_id, 'userId', _uid, 'name', _name, 'activityType', _type));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_activity_call(_call_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;
  UPDATE public.activity_calls SET ended_at = now()
  WHERE id = _call_id AND user_id = auth.uid() AND ended_at IS NULL;
END;
$$;

-- Sinais ativos visíveis para mim (os meus + os dos amigos), com quem vai.
CREATE OR REPLACE FUNCTION public.list_active_friend_calls()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  activity_type text,
  starts_at timestamptz,
  expires_at timestamptz,
  note text,
  lat double precision,
  lng double precision,
  destination_id uuid,
  place_name text,
  is_mine boolean,
  my_answer text,
  going jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id, c.user_id, p.full_name, p.username, p.avatar_url,
    c.activity_type, c.starts_at, c.expires_at, c.note, c.lat, c.lng,
    c.destination_id, c.place_name,
    (c.user_id = auth.uid()) AS is_mine,
    (SELECT r.answer FROM public.activity_call_responses r WHERE r.call_id = c.id AND r.user_id = auth.uid()) AS my_answer,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', gp.id, 'name', COALESCE(gp.full_name, gp.username), 'avatarUrl', gp.avatar_url) ORDER BY r.created_at)
      FROM public.activity_call_responses r
      JOIN public.profiles gp ON gp.id = r.user_id
      WHERE r.call_id = c.id AND r.answer = 'going'
    ), '[]'::jsonb) AS going
  FROM public.activity_calls c
  JOIN public.profiles p ON p.id = c.user_id
  WHERE auth.uid() IS NOT NULL
    AND c.ended_at IS NULL
    AND c.expires_at > now()
    AND (c.user_id = auth.uid() OR public.are_friends(auth.uid(), c.user_id))
  ORDER BY (c.user_id = auth.uid()) DESC, c.starts_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.create_activity_call(text, integer, double precision, double precision, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_activity_call(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.end_activity_call(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_active_friend_calls() TO authenticated;
