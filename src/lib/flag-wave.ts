// Ondulação de bandeira (funções puras). A bandeira é presa no mastro (lado
// esquerdo): a ponta presa não se mexe e a ondulação cresce até a ponta livre.

export type WavePoint = {
  /** Deslocamento vertical do trecho (px). */
  dy: number;
  /** Inclinação da onda (-1..1), usada para o sombreado. */
  slope: number;
};

/**
 * @param u        posição ao longo da bandeira (0 = mastro, 1 = ponta livre)
 * @param timeMs   tempo em milissegundos
 * @param amp      amplitude máxima na ponta livre (px)
 * @param waves    quantas ondas cabem na bandeira
 */
export function flagWave(u: number, timeMs: number, amp: number, waves = 1.35): WavePoint {
  const x = Math.min(1, Math.max(0, u));
  // A amplitude cresce suavemente a partir do mastro (nunca se mexe em u = 0).
  const env = x * x * (3 - 2 * x) * 0.6 + x * 0.4;
  const phase = x * Math.PI * 2 * waves - timeMs * 0.0042;
  return { dy: Math.sin(phase) * amp * env, slope: Math.cos(phase) * env };
}

/** Quanto escurecer (slope > 0) ou clarear (slope < 0) o trecho para dar volume. */
export function shadeFor(slope: number): { dark: number; light: number } {
  const a = Math.min(1, Math.abs(slope)) * 0.24;
  return slope > 0 ? { dark: a, light: 0 } : { dark: 0, light: a * 0.55 };
}
