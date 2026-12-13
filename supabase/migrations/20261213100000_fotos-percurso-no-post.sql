-- ============================================================================
-- Fotos tiradas DURANTE a gravação (user_activities.photos) passam a entrar no
-- post da comunidade (carrossel). Corrige as atividades já gravadas: junta a
-- foto escolhida ao finalizar (image_url, quando não é a imagem do mapa) com as
-- fotos do percurso, nos posts que ainda não têm galeria própria. Idempotente.
-- ============================================================================
UPDATE public.community_posts cp
SET media = sub.media
FROM (
  SELECT
    ua.id AS activity_id,
    (
      SELECT jsonb_agg(jsonb_build_object('type', 'image', 'url', u) ORDER BY ord)
      FROM (
        SELECT DISTINCT ON (u) u, ord
        FROM (
          SELECT ua.image_url AS u, 0 AS ord
          WHERE ua.image_url IS NOT NULL AND ua.image_url IS DISTINCT FROM ua.map_snapshot_url
          UNION ALL
          SELECT p ->> 'url', 1 + row_number() OVER ()
          FROM jsonb_array_elements(ua.photos) AS p
          WHERE p ->> 'url' IS NOT NULL
        ) x
        ORDER BY u, ord
        LIMIT 10
      ) y
    ) AS media
  FROM public.user_activities ua
  WHERE jsonb_typeof(ua.photos) = 'array' AND jsonb_array_length(ua.photos) > 0
) sub
WHERE cp.activity_id = sub.activity_id
  AND sub.media IS NOT NULL
  AND (cp.media IS NULL OR jsonb_typeof(cp.media) <> 'array' OR jsonb_array_length(cp.media) = 0);
