-- "Em atividade" precisa ser verdade.
-- Antes: is_live = existe atividade 'in_progress' + posição recente. Atividades
-- abandonadas (nunca finalizadas) ficam 'in_progress' para sempre, e com a
-- presença automática (posição a cada 30 s) a pessoa aparecia "Fazendo agora:
-- Caminhada" sem estar gravando nada.
-- Agora: o app grava profiles.live_heartbeat_at SÓ enquanto a tela de gravação
-- está rastreando. is_live = atividade 'in_progress' + heartbeat nos últimos
-- 5 min. activity_type só é exposto quando is_live (senão NULL).
-- Idempotente.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS live_heartbeat_at timestamptz;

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
  CASE WHEN l.live THEN public.live_activity_type(p.id) END AS activity_type,
  l.live AS is_live,
  (p.location_updated_at > (now() - interval '3 minutes')) AS is_online,
  p.sos_active,
  p.sos_since
FROM public.profiles p
CROSS JOIN LATERAL (
  SELECT (
    p.live_heartbeat_at IS NOT NULL
    AND p.live_heartbeat_at > (now() - interval '5 minutes')
    AND public.live_activity_type(p.id) IS NOT NULL
  ) AS live
) l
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
