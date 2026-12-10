import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { fetchMyLegalStatus, fetchMyProfile, getCachedLegalAccepted, touchLastSeen } from "@/lib/api";
import { WelcomeSplash } from "@/components/WelcomeSplash";
import { usePresencePublisher } from "@/hooks/use-presence-publisher";
import { SosBanner } from "@/components/SosBanner";
import { OnboardingGuide } from "@/components/OnboardingGuide";
import {
  isOnboardingHidden,
  markOnboardingShownThisSession,
  setOnboardingHidden,
  wasOnboardingShownThisSession,
} from "@/lib/onboarding-pref";
import { LEGAL_DOC_VERSION } from "@/lib/legal-content";
import { isPublicPath, resolveAuthRedirect } from "@/lib/auth-guard";

/** Gênero e data de nascimento preenchidos = cadastro completo. */
export function isProfileComplete(profile: unknown): boolean {
  const p = profile as { birth_date?: string | null; gender?: string | null } | null;
  return !!p && !!p.birth_date && !!p.gender;
}

/**
 * Portão de acesso: sem login só as telas públicas (login, cadastro, termos,
 * etc.). Logado: termos → completar cadastro → app. Deve ficar dentro do
 * AuthProvider e do QueryClientProvider.
 */
export function useAuthGate() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { pathname } = useLocation();

  const { data: legal } = useQuery({
    queryKey: ["my-legal-status", user?.id],
    queryFn: fetchMyLegalStatus,
    enabled: !!user && !loading,
    staleTime: 60_000,
  });
  const { data: profile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: fetchMyProfile,
    enabled: !!user && !loading,
    // Sem resposta, o "completar cadastro" (nascimento/gênero) nunca era
    // exigido: tenta de novo até conseguir.
    retry: 5,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15_000),
    refetchInterval: (q) => (q.state.data === undefined ? 20_000 : false),
  });

  // Aceite memorizado no aparelho vale mesmo com a rede oscilando (não tira o
  // usuário da gravação para a tela de termos).
  const cachedAccepted = user ? getCachedLegalAccepted(user.id) === LEGAL_DOC_VERSION : false;
  const termsAccepted = cachedAccepted
    ? true
    : legal === undefined
      ? undefined
      : legal.acceptedVersion === LEGAL_DOC_VERSION;
  const profileComplete = profile === undefined ? undefined : isProfileComplete(profile);

  const redirectTo = resolveAuthRedirect({
    authLoading: loading,
    isAuthenticated: !!user,
    pathname,
    termsAccepted,
    profileComplete,
  });

  useEffect(() => {
    if (redirectTo && redirectTo !== pathname) {
      router.navigate({ to: redirectTo, replace: true });
    }
  }, [redirectTo, pathname, router]);

  // Bloqueia o conteúdo protegido enquanto a sessão carrega ou o redirect ocorre.
  const blocked = (loading && !isPublicPath(pathname)) || (!!redirectTo && redirectTo !== pathname);
  // Logado, termos aceitos e cadastro completo = está dentro do app (boas-vindas liberadas).
  const inApp = !!user && termsAccepted === true && profileComplete === true && !redirectTo;
  const fullName = (profile as { full_name?: string | null } | null | undefined)?.full_name ?? null;

  const createdAt = (profile as { created_at?: string | null } | null | undefined)?.created_at ?? null;
  return { user, blocked, inApp, fullName, createdAt };
}

const WELCOME_KEY = "outvitar:welcome-shown:";
export const OPEN_ONBOARDING_EVENT = "outvitar:open-onboarding";

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, blocked, inApp, fullName } = useAuthGate();
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  // Guia do app: para todos, uma vez a cada abertura do app, até a pessoa
  // marcar "Não mostrar mais" (pode religar no Perfil).
  useEffect(() => {
    if (!inApp || !user) return;
    if (isOnboardingHidden(user.id) || wasOnboardingShownThisSession(user.id)) return;
    markOnboardingShownThisSession(user.id);
    setOnboardingOpen(true);
  }, [inApp, user]);

  // "Rever o guia" no Perfil.
  useEffect(() => {
    const open = () => setOnboardingOpen(true);
    window.addEventListener(OPEN_ONBOARDING_EVENT, open);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, open);
  }, []);

  const closeOnboarding = (dontShowAgain: boolean) => {
    setOnboardingOpen(false);
    setWelcomeOpen(false);
    if (user && dontShowAgain) setOnboardingHidden(user.id, true);
  };

  // Boas-vindas uma vez por abertura/login (sessionStorage zera ao fechar o app).
  useEffect(() => {
    if (!inApp || !user) return;
    try {
      if (sessionStorage.getItem(WELCOME_KEY + user.id)) return;
      sessionStorage.setItem(WELCOME_KEY + user.id, "1");
    } catch {
      /* sessionStorage indisponível: mostra mesmo assim */
    }
    setWelcomeOpen(true);
  }, [inApp, user]);

  // Último acesso: registra ao entrar e ao voltar para o primeiro plano
  // (o servidor limita a 1 gravação a cada 5 minutos).
  useEffect(() => {
    if (!user) return;
    void touchLastSeen();
    const onVisible = () => {
      if (document.visibilityState === "visible") void touchLastSeen();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user]);

  // Presença automática (30 s) enquanto o app está aberto e há compartilhamento ativo.
  usePresencePublisher(user?.id, inApp);

  if (blocked) return <div className="min-h-screen bg-background" aria-busy="true" />;
  return (
    <>
      {children}
      {inApp && <SosBanner />}
      {welcomeOpen && !onboardingOpen && <WelcomeSplash fullName={fullName} onDone={() => setWelcomeOpen(false)} />}
      {onboardingOpen && inApp && <OnboardingGuide onDone={closeOnboarding} />}
    </>
  );
}
