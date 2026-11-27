-- 1) Catálogo de modalidades coerente com o Gravar:
--    trilha mostra ritmo (min/km) como no Gravar; wakeboard é esporte de
--    velocidade (estava com ritmo por 100 m, que é de natação).
-- 2) Serviço de parceiro com destino que não está na lista: destination_id
--    passa a ser opcional e entra destination_name (texto livre). Pelo menos um
--    dos dois é obrigatório.
-- 3) Sugestões de amizade: além de amigo-em-comum e mesma atividade, sugere
--    parceiros e pessoas ativas no app (para quem ainda não tem amigos não
--    ficar sem sugestões, como no Instagram).
-- Idempotente.

UPDATE public.activity_types SET metric_form = 'pace_km' WHERE code = 'trilha' AND metric_form <> 'pace_km';
UPDATE public.activity_types SET metric_form = 'speed_elevation' WHERE code = 'wakeboard' AND metric_form <> 'speed_elevation';

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS destination_name text;
ALTER TABLE public.services ALTER COLUMN destination_id DROP NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.services
    ADD CONSTRAINT services_destination_required
    CHECK (destination_id IS NOT NULL OR length(btrim(coalesce(destination_name, ''))) > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.suggest_friends(_limit integer DEFAULT 20)
RETURNS TABLE (
  id uuid,
  full_name text,
  username text,
  avatar_url text,
  reason text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  RETURN QUERY
  WITH
  related AS (
    SELECT addressee_id AS other FROM public.user_friends WHERE requester_id = _uid
    UNION
    SELECT requester_id AS other FROM public.user_friends WHERE addressee_id = _uid
  ),
  my_friends AS (
    SELECT addressee_id AS friend FROM public.user_friends
      WHERE requester_id = _uid AND status = 'accepted'
    UNION
    SELECT requester_id AS friend FROM public.user_friends
      WHERE addressee_id = _uid AND status = 'accepted'
  ),
  fof AS (
    SELECT DISTINCT
      CASE WHEN uf.requester_id = mf.friend THEN uf.addressee_id ELSE uf.requester_id END AS candidate,
      0 AS pri
    FROM public.user_friends uf
    JOIN my_friends mf
      ON (uf.requester_id = mf.friend OR uf.addressee_id = mf.friend)
    WHERE uf.status = 'accepted'
  ),
  my_types AS (
    SELECT DISTINCT activity_type FROM public.user_activities
      WHERE user_id = _uid AND status = 'completed' AND activity_type IS NOT NULL
  ),
  common AS (
    SELECT DISTINCT ua.user_id AS candidate, 1 AS pri
    FROM public.user_activities ua
    JOIN my_types mt ON ua.activity_type = mt.activity_type
    WHERE ua.status = 'completed' AND ua.user_id <> _uid
  ),
  partners AS (
    SELECT p.id AS candidate, 2 AS pri
    FROM public.profiles p
    WHERE p.role = 'partner' AND coalesce(p.status, 'active') = 'active'
  ),
  active_users AS (
    SELECT ua.user_id AS candidate, 3 AS pri
    FROM public.user_activities ua
    WHERE ua.status = 'completed' AND ua.start_time > now() - interval '90 days'
    GROUP BY ua.user_id
  ),
  candidates AS (
    SELECT candidate, pri FROM fof
    UNION ALL SELECT candidate, pri FROM common
    UNION ALL SELECT candidate, pri FROM partners
    UNION ALL SELECT candidate, pri FROM active_users
  ),
  ranked AS (
    SELECT candidate, MIN(pri) AS pri, COUNT(*) AS hits
    FROM candidates
    GROUP BY candidate
  )
  SELECT p.id,
         p.full_name,
         p.username,
         p.avatar_url,
         CASE r.pri
           WHEN 0 THEN 'friend_of_friend'
           WHEN 1 THEN 'common_activity'
           WHEN 2 THEN 'partner'
           ELSE 'active_user'
         END AS reason
  FROM ranked r
  JOIN public.profiles p ON p.id = r.candidate
  WHERE r.candidate <> _uid
    AND public.can_see_user(p.id)
    AND r.candidate NOT IN (SELECT other FROM related)
  ORDER BY r.pri ASC, r.hits DESC, p.full_name ASC NULLS LAST
  LIMIT GREATEST(1, LEAST(_limit, 50));
END;
$function$;
GRANT EXECUTE ON FUNCTION public.suggest_friends(integer) TO authenticated;
