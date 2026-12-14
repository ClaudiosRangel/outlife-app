-- Opinião do app com "termômetro" (padrão de mercado):
--   * rating 1-5 = CSAT com carinhas (Muito ruim, Ruim, Regular, Bom, Muito bom)
--   * nps 0-10   = "Quanto você recomendaria o OutVitar a um amigo?"
--   * liked      = o que mais gostou (chips)
--   * suggestion = o que poderia melhorar
--   * source     = 'prompt' (pergunta automática) ou 'manual' (menu do Perfil)
-- message deixa de ser obrigatória (a pergunta automática pode vir só com notas).
-- Idempotente.

ALTER TABLE public.user_feedback ALTER COLUMN message DROP NOT NULL;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS nps integer;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS liked text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS suggestion text;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

DO $$ BEGIN
  ALTER TABLE public.user_feedback ADD CONSTRAINT user_feedback_nps_range CHECK (nps IS NULL OR nps BETWEEN 0 AND 10);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.user_feedback ADD CONSTRAINT user_feedback_has_content
    CHECK (rating IS NOT NULL OR nps IS NOT NULL OR COALESCE(trim(message), '') <> '' OR COALESCE(trim(suggestion), '') <> '');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DROP FUNCTION IF EXISTS public.admin_fetch_feedback(integer);
CREATE OR REPLACE FUNCTION public.admin_fetch_feedback(_limit integer DEFAULT 100)
RETURNS TABLE (
  id uuid, author_id uuid, full_name text, avatar_url text,
  rating integer, nps integer, liked text[], message text, suggestion text, source text,
  created_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT f.id, f.author_id, p.full_name, p.avatar_url,
         f.rating, f.nps, f.liked, f.message, f.suggestion, f.source, f.created_at
  FROM public.user_feedback f
  JOIN public.profiles p ON p.id = f.author_id
  WHERE public.is_admin(auth.uid())
  ORDER BY f.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(_limit, 100), 500));
$$;
GRANT EXECUTE ON FUNCTION public.admin_fetch_feedback(integer) TO authenticated;
