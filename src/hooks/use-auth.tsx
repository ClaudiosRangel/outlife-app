import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  loading: boolean;
};

const AuthContext = createContext<AuthContextValue>({ user: null, session: null, loading: true });

/**
 * Sessão guardada no aparelho pelo Supabase (chave `sb-<ref>-auth-token`).
 * Usada quando o token venceu e não há internet para renová-lo: o Supabase
 * devolve sessão nula nesse caso, mas a sessão continua válida e será renovada
 * quando a conexão voltar. Sem isso o app jogava o usuário para o login no
 * meio da trilha e a atividade parava.
 */
function readStoredSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Session | { currentSession?: Session } | null;
      const s = (parsed && "currentSession" in parsed ? parsed.currentSession : parsed) as Session | null;
      if (s?.user?.id && s.refresh_token) return s;
    }
  } catch {
    /* armazenamento indisponível */
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    const apply = (s: Session | null) => {
      sessionRef.current = s;
      setSession(s);
      setLoading(false);
    };

    // Set up listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) {
        apply(s);
      } else if (event === "SIGNED_OUT") {
        // Saída real (botão Sair ou token revogado no servidor).
        apply(null);
      } else {
        // Sessão nula sem SIGNED_OUT = falha de rede ao renovar o token.
        // Mantém o usuário logado com a sessão guardada no aparelho.
        apply(sessionRef.current ?? readStoredSession());
      }

      // O link de e-mail de recuperação de senha (`resetPasswordForEmail`)
      // depende da URL de redirect estar na allowlist do Supabase (Auth →
      // URL Configuration → Redirect URLs). Mesmo com o wildcard
      // `https://outlife-app.vercel.app/**` cadastrado, o Supabase pode
      // não casar o path exato solicitado (`/redefinir-senha`) e cair de
      // volta na Site URL pura (raiz `/`) — nesse caso o evento
      // PASSWORD_RECOVERY ainda dispara normalmente (a sessão de
      // recuperação é estabelecida), só a página é que fica errada. Este
      // listener global garante que, de qualquer página em que o usuário
      // aterrissar com esse evento, ele seja levado para a tela correta de
      // redefinição de senha.
      if (event === "PASSWORD_RECOVERY" && typeof window !== "undefined" && window.location.pathname !== "/redefinir-senha") {
        router.navigate({ to: "/redefinir-senha" });
      }
    });
    // Then check existing session
    supabase.auth.getSession().then(({ data, error }) => {
      if (data.session) apply(data.session);
      else if (error) apply(sessionRef.current ?? readStoredSession());
      else apply(null);
    });
    // Ao voltar a internet, tenta renovar a sessão guardada.
    const onOnline = () => {
      void supabase.auth.getSession();
    };
    window.addEventListener("online", onOnline);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("online", onOnline);
    };
  }, [router]);

  return (
    <AuthContext.Provider value={{ user: session?.user ?? null, session, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
