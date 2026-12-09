-- ============================================================================
-- Texto automático do post de atividade: distância acima de 999,9 km saía
-- "###.#" (o formato 'FM990.0' só tem 3 dígitos inteiros). Novo formato com
-- até 9 dígitos. Também cobre as modalidades novas (corrida, natação…).
-- Corrige os posts já publicados com "###.#". Idempotente.
-- ============================================================================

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
    v_distancia := to_char(round(v_metros / 1000.0, 1), 'FM999999990.0') || ' km';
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
    WHEN 'corrida'   THEN 'uma corrida'
    WHEN 'natacao'   THEN 'uma natação'
    WHEN 'remo'      THEN 'uma remada'
    WHEN 'escalada'  THEN 'uma escalada'
    WHEN 'voo_livre' THEN 'um voo livre'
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

-- Corrige os posts que já saíram com "###.#".
UPDATE public.community_posts cp
SET text = replace(cp.text, '###.# km', to_char(round(ua.distance_meters / 1000.0, 1), 'FM999999990.0') || ' km')
FROM public.user_activities ua
WHERE cp.activity_id = ua.id
  AND cp.text LIKE '%###.# km%'
  AND ua.distance_meters IS NOT NULL;
