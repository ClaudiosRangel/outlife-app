// Preferência "Pausa automática ao parar" (padrão LIGADA, como no Strava).
// Guardada no aparelho; o rastreador lê a cada leitura de GPS.
const KEY = "outvitar:auto-pause";

export function isAutoPauseEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setAutoPauseEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* sem storage: segue no padrão */
  }
}
