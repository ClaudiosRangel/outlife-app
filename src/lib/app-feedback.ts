// Opinião do app: "termômetros" usados no mercado e a regra de quando
// perguntar automaticamente (funções puras, testadas).
//
// - CSAT (satisfação) com 5 carinhas: a escala mais usada em apps (iFood,
//   Nubank, Uber). Rótulos de "Muito ruim" a "Muito bom", nota 1-5.
// - NPS (Net Promoter Score): "de 0 a 10, quanto você recomendaria?".
//   Promotores 9-10, neutros 7-8, detratores 0-6.
//   NPS = % promotores - % detratores (vai de -100 a +100).

export const CSAT_OPTIONS = [
  { value: 1, emoji: "😠", label: "Muito ruim" },
  { value: 2, emoji: "🙁", label: "Ruim" },
  { value: 3, emoji: "😐", label: "Regular" },
  { value: 4, emoji: "🙂", label: "Bom" },
  { value: 5, emoji: "😍", label: "Muito bom" },
] as const;

export function csatLabel(value: number | null | undefined): string | null {
  return CSAT_OPTIONS.find((o) => o.value === value)?.label ?? null;
}

export const LIKED_OPTIONS = [
  "Gravar atividades",
  "Mapa e Explorar",
  "Comunidade",
  "Amigos ao vivo",
  "Eventos",
  "Parceiros",
  "Ranking e conquistas",
  "Chat",
] as const;

export type NpsGroup = "promotor" | "neutro" | "detrator";

export function npsGroup(score: number): NpsGroup {
  if (score >= 9) return "promotor";
  if (score >= 7) return "neutro";
  return "detrator";
}

/** NPS de uma lista de notas 0-10 (null se não houver notas). */
export function npsScore(scores: Array<number | null | undefined>): number | null {
  const valid = scores.filter((s): s is number => typeof s === "number" && s >= 0 && s <= 10);
  if (valid.length === 0) return null;
  const prom = valid.filter((s) => s >= 9).length;
  const det = valid.filter((s) => s <= 6).length;
  return Math.round(((prom - det) / valid.length) * 100);
}

/** Pergunta que muda conforme a nota (como Hotjar/Typeform): pede o "porquê". */
export function suggestionPrompt(csat: number | null): string {
  if (csat == null) return "O que poderia melhorar no app?";
  if (csat <= 2) return "Poxa! O que deu errado? Conta pra gente o que melhorar.";
  if (csat === 3) return "O que faltou para ser muito bom?";
  return "Que bom! O que poderia deixar o app ainda melhor?";
}

/**
 * Quando mostrar a pergunta automática (uma única vez por usuário):
 * depois da 1ª atividade concluída OU a partir do 2º acesso ao app.
 * Nunca durante uma gravação nem em telas de login/cadastro.
 */
export function shouldPromptFeedback(input: {
  alreadyPrompted: boolean;
  appOpens: number;
  completedActivities: number;
  recording: boolean;
  pathname: string;
}): boolean {
  if (input.alreadyPrompted || input.recording) return false;
  if (BLOCKED_PATHS.some((p) => input.pathname === p || input.pathname.startsWith(p + "/"))) return false;
  return input.completedActivities >= 1 || input.appOpens >= 2;
}

const BLOCKED_PATHS = [
  "/login",
  "/cadastro",
  "/completar-perfil",
  "/redefinir-senha",
  "/email-confirmado",
  "/termos",
  "/privacidade",
  "/atividade/rastrear",
  "/rota-nova",
  "/chat",
];
