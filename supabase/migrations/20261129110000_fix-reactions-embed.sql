-- Corrige o feed da Comunidade (vazio desde a 20261129100000): a FK
-- post_reactions.user_id -> profiles criou um 2º caminho community_posts <->
-- profiles (via post_reactions) e o PostgREST passou a recusar o embed
-- "author:profiles(...)" com PGRST201 (relação ambígua).
-- A FK passa a apontar para auth.users (schema não exposto ao PostgREST): mesma
-- integridade e mesmo ON DELETE CASCADE, sem o caminho ambíguo. Idempotente.
-- REGRA: tabela nova que ligue community_posts a profiles não pode ter FK para
-- profiles; use auth.users.

ALTER TABLE public.post_reactions DROP CONSTRAINT IF EXISTS post_reactions_user_id_fkey;
DO $$ BEGIN
  ALTER TABLE public.post_reactions
    ADD CONSTRAINT post_reactions_user_id_auth_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
