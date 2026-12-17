-- Atividade com motor (moto, carro, e-bike, lancha...) fica FORA de ranking,
-- ligas semanais e segmentos/KOM: competir com quem usa esforço físico é
-- injusto. A atividade continua salva normalmente no perfil.
--
-- 1) user_activities.is_motorized (padrão false) + motorized_source
--    ('user' = a pessoa escolheu; 'auto' = velocidade incompatível com a
--    modalidade, marcada pelo app).
-- 2) Ao marcar uma atividade como motor, apaga os esforços de segmento dela.
-- 3) Reescreve (a partir da definição que já existe no banco) as funções de
--    ranking/liga/segmentos para ignorar atividades com motor:
--    fetch_activity_ranking, fetch_league_standings, process_league_rollover,
--    detect_segment_efforts.
-- Idempotente: rodar de novo não duplica nem quebra nada.

ALTER TABLE public.user_activities ADD COLUMN IF NOT EXISTS is_motorized boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_activities ADD COLUMN IF NOT EXISTS motorized_source text;
CREATE INDEX IF NOT EXISTS user_activities_motorized_idx ON public.user_activities (user_id) WHERE is_motorized;

CREATE OR REPLACE FUNCTION public.trg_motorized_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.segment_efforts WHERE activity_id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_activities_motorized ON public.user_activities;
CREATE TRIGGER trg_user_activities_motorized
  AFTER UPDATE OF is_motorized ON public.user_activities
  FOR EACH ROW
  WHEN (NEW.is_motorized AND NOT OLD.is_motorized)
  EXECUTE FUNCTION public.trg_motorized_cleanup();

-- Troca "FROM public.user_activities <alias>" por um filtro que ignora motor,
-- mantendo o alias e o restante da função como está hoje.
DO $$
DECLARE
  r record;
  def text;
  newdef text;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('fetch_activity_ranking', 'fetch_league_standings', 'process_league_rollover', 'detect_segment_efforts')
  LOOP
    def := pg_get_functiondef(r.oid);
    newdef := regexp_replace(
      def,
      'from\s+public\.user_activities\s+(ua|a)\y',
      'from (select * from public.user_activities where not coalesce(is_motorized, false)) \1',
      'gi'
    );
    IF newdef <> def THEN
      EXECUTE newdef;
      RAISE NOTICE 'Função % atualizada para ignorar atividades com motor', r.proname;
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
