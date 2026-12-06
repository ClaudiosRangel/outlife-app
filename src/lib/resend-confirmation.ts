// Reenvio do e-mail de confirmação de cadastro. Cada reenvio invalida o link
// anterior: o usuário deve abrir SEMPRE o e-mail mais recente.
import { supabase } from "@/integrations/supabase/client";
import { getAuthRedirectUrl } from "@/lib/auth-redirect";

/** E-mail como o Supabase guarda: sem espaços nas pontas e em minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function resendConfirmationEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: normalizeEmail(email),
    options: { emailRedirectTo: getAuthRedirectUrl("/email-confirmado") },
  });
  if (error) throw error;
}
