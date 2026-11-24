-- Presença automática + SOS (socorro).
--
-- 1) profiles: sos_active / sos_since / sos_prev_mode.
-- 2) RPC set_sos(_active, _lat, _lng): liga/desliga o socorro. Ao ligar, força a
--    visibilidade para pelo menos "friends", grava a posição e notifica todos os
--    amigos aceitos (notifications type 'sos' -> push). Só o próprio usuário
--    desliga (auth.uid()).
-- 3) VIEW public_user_locations_live recriada com is_online (posição < 3 min),
--    sos_active e sos_since. Usuário em SOS ignora a janela de 24h.
-- Idempotente.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sos_active boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sos_since timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sos_prev_mode text;

CREATE OR REPLACE FUNCTION public.set_sos(_active boolean, _lat double precision DEFAULT NULL, _lng double precision DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _mode text;
  _name text;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;

  SELECT location_sharing_mode, COALESCE(full_name, username, 'Um amigo')
    INTO _mode, _name
  FROM public.profiles WHERE id = _uid;

  IF _active THEN
    IF _lat IS NULL OR _lng IS NULL OR _lat NOT BETWEEN -90 AND 90 OR _lng NOT BETWEEN -180 AND 180 THEN
      RAISE EXCEPTION 'Posição inválida para o SOS';
    END IF;

    UPDATE public.profiles SET
      sos_prev_mode = CASE WHEN sos_active THEN sos_prev_mode ELSE COALESCE(location_sharing_mode, 'none') END,
      location_sharing_mode = CASE WHEN COALESCE(location_sharing_mode, 'none') = 'none' THEN 'friends' ELSE location_sharing_mode END,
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
      location_sharing_mode = COALESCE(sos_prev_mode, location_sharing_mode),
      latitude = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode) = 'none' THEN NULL ELSE latitude END,
      longitude = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode) = 'none' THEN NULL ELSE longitude END,
      location_updated_at = CASE WHEN COALESCE(sos_prev_mode, location_sharing_mode) = 'none' THEN NULL ELSE location_updated_at END,
      sos_prev_mode = NULL
    WHERE id = _uid;
  END IF;
END;
$$;

-- Notificação aos amigos: função separada, chamada pelo cliente só quando o SOS
-- é DISPARADO (evita reenviar a cada atualização de posição).
CREATE OR REPLACE FUNCTION public.notify_friends_sos()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _name text;
  _active boolean;
  _lat double precision;
  _lng double precision;
  _count integer;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;
  SELECT COALESCE(full_name, username, 'Um amigo'), sos_active, latitude, longitude
    INTO _name, _active, _lat, _lng
  FROM public.profiles WHERE id = _uid;
  IF NOT COALESCE(_active, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (recipient_id, type, payload)
  SELECT CASE WHEN f.requester_id = _uid THEN f.addressee_id ELSE f.requester_id END,
         'sos',
         jsonb_build_object('userId', _uid, 'name', _name, 'lat', _lat, 'lng', _lng)
  FROM public.user_friends f
  WHERE f.status = 'accepted' AND (f.requester_id = _uid OR f.addressee_id = _uid);
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_sos(boolean, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_friends_sos() TO authenticated;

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
  ) AS is_live,
  (p.location_updated_at > (now() - interval '3 minutes')) AS is_online,
  p.sos_active,
  p.sos_since
FROM public.profiles p
WHERE p.latitude IS NOT NULL
  AND p.longitude IS NOT NULL
  AND p.location_updated_at IS NOT NULL
  AND (p.location_updated_at > (now() - interval '24 hours') OR p.sos_active)
  AND (
    p.location_sharing_mode = 'public'
    OR (p.location_sharing_mode = 'friends' AND public.are_friends(auth.uid(), p.id))
    OR p.id = auth.uid()
  );
GRANT SELECT ON public.public_user_locations_live TO anon, authenticated;
