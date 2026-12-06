-- ============================================================================
-- Contador no ícone do app via push (badge real)
-- ============================================================================
-- BUG: fn_dispatch_push_notification passava to_jsonb(NEW) (a própria linha
-- da notificação) para fn_send_native_push, que lê `_payload ->> 'badge'`.
-- A linha não tem esse campo, então o badge enviado era SEMPRE 0 — no iPhone
-- isso ZERA o contador do ícone, e no Android o número nunca aparece.
--
-- Correção: calcula as não lidas do destinatário (notificações + mensagens
-- diretas) e envia no payload. Idempotente (CREATE OR REPLACE).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_dispatch_push_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  token_row RECORD;
  sub_row RECORD;
  _unread INT := 0;
  _payload JSONB;
BEGIN
  BEGIN
    SELECT count(*) INTO _unread
    FROM public.notifications
    WHERE recipient_id = NEW.recipient_id AND NOT is_read;
  EXCEPTION WHEN OTHERS THEN
    _unread := 1;
  END;
  BEGIN
    _unread := _unread + (
      SELECT count(*) FROM public.direct_messages
      WHERE recipient_id = NEW.recipient_id AND read_at IS NULL
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- tabela de mensagens ausente: conta só as notificações
  END;
  _payload := to_jsonb(NEW) || jsonb_build_object('badge', GREATEST(_unread, 1));

  -- Cada envio isolado; falha em um token nunca aborta a transação.
  FOR token_row IN
    SELECT token, platform FROM public.native_push_tokens
    WHERE user_id = NEW.recipient_id AND is_active
  LOOP
    BEGIN
      PERFORM public.fn_send_native_push(token_row.token, token_row.platform, NEW.type, _payload);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  FOR sub_row IN
    SELECT endpoint, p256dh, auth FROM public.web_push_subscriptions
    WHERE user_id = NEW.recipient_id AND is_active
  LOOP
    BEGIN
      PERFORM public.fn_send_web_push(sub_row.endpoint, sub_row.p256dh, sub_row.auth, NEW.type, _payload);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;
