// Atividade com motor (moto, carro, e-bike, lancha...) NÃO entra em ranking,
// liga nem segmentos: competir com quem usa esforço físico seria injusto.
// Funções puras, testadas.

/** Velocidade média em movimento (km/h) acima da qual a modalidade é implausível sem motor. */
export const MOTOR_SUSPECT_KMH: Record<string, number> = {
  caminhada: 9,
  trilha: 12,
  corrida: 26,
  pedalada: 55,
  natacao: 8,
  escalada: 8,
  remo: 25,
};

export type MotorSource = "user" | "auto";

export type MotorDecision = { motorized: boolean; source: MotorSource | null };

/**
 * Média de velocidade (km/h) incompatível com esforço físico na modalidade?
 * Só avalia trechos com distância mínima (1 km) e modalidades conhecidas
 * (voo livre, surf, skate etc. têm velocidades que dependem de gravidade/ondas).
 */
export function looksMotorized(input: {
  activityType: string | null | undefined;
  distanceMeters: number;
  movingSeconds: number;
}): boolean {
  const limit = input.activityType ? MOTOR_SUSPECT_KMH[input.activityType] : undefined;
  if (!limit) return false;
  if (!(input.distanceMeters >= 1000) || !(input.movingSeconds > 0)) return false;
  const kmh = (input.distanceMeters / input.movingSeconds) * 3.6;
  return kmh > limit;
}

/** Decisão final: a escolha do usuário vale; senão, a suspeita automática marca. */
export function decideMotorized(input: {
  userSaidMotor: boolean;
  activityType: string | null | undefined;
  distanceMeters: number;
  movingSeconds: number;
}): MotorDecision {
  if (input.userSaidMotor) return { motorized: true, source: "user" };
  if (looksMotorized(input)) return { motorized: true, source: "auto" };
  return { motorized: false, source: null };
}

const KEY = "outvitar:activity-motorized";

/** Escolha do usuário para a atividade em andamento (sobrevive a reabrir o app). */
export function getMotorChoice(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMotorChoice(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    /* sem storage */
  }
}
