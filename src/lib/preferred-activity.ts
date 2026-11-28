// Modalidade preferida/última usada, guardada no aparelho. Alimenta o atalho
// "Começar atividade" do Início, o destaque do seletor do Gravar e é escolhida
// no guia de primeiro uso.
const KEY = "outvitar:preferred-activity";

/** Ordem de destaque no seletor do Gravar (as mais comuns primeiro). */
export const FEATURED_ACTIVITY_CODES = ["trilha", "caminhada", "corrida", "pedalada", "natacao", "voo_livre"];

export function getPreferredActivity(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setPreferredActivity(code: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (code) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch {
    /* armazenamento indisponível */
  }
}

/**
 * Ordena as modalidades para o seletor: a preferida primeiro, depois as
 * destacadas na ordem fixa, depois o resto na ordem recebida. Função pura.
 */
export function orderActivityOptions<T extends { code: string }>(options: T[], preferred: string | null): T[] {
  const rank = (code: string) => {
    if (preferred && code === preferred) return -1;
    const i = FEATURED_ACTIVITY_CODES.indexOf(code);
    return i >= 0 ? i : 100;
  };
  return options
    .map((o, i) => ({ o, i }))
    .sort((a, b) => rank(a.o.code) - rank(b.o.code) || a.i - b.i)
    .map((x) => x.o);
}
