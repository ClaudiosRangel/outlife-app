// Preferência do guia do app: aparece ao abrir o app (uma vez por abertura)
// até o usuário marcar "Não mostrar mais". Pode religar no Perfil.
const HIDE_KEY = "outvitar:onboarding-hidden:";
const SESSION_KEY = "outvitar:onboarding-shown:";

export function isOnboardingHidden(userId: string): boolean {
  try {
    return localStorage.getItem(HIDE_KEY + userId) === "1";
  } catch {
    return false;
  }
}

export function setOnboardingHidden(userId: string, hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(HIDE_KEY + userId, "1");
    else localStorage.removeItem(HIDE_KEY + userId);
  } catch {
    /* armazenamento indisponível */
  }
}

/** Já apareceu nesta abertura do app? (sessionStorage zera ao fechar o app) */
export function wasOnboardingShownThisSession(userId: string): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY + userId) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingShownThisSession(userId: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY + userId, "1");
  } catch {
    /* armazenamento indisponível */
  }
}
