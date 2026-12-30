// Altura do teclado virtual a partir da área visível da janela (funções puras).
// No iPhone o teclado é sobreposto à página: `visualViewport.height` encolhe,
// mas `window.innerHeight` não. Abaixo de 80 px a diferença é só barra de
// endereço/gesto, não teclado.

export const MIN_KEYBOARD_PX = 80;

export function keyboardHeightFrom(input: {
  innerHeight: number;
  vvHeight: number;
  vvOffsetTop: number;
}): number {
  const kb = Math.round(input.innerHeight - input.vvHeight - input.vvOffsetTop);
  return Number.isFinite(kb) && kb > MIN_KEYBOARD_PX ? kb : 0;
}

/** Espaço extra no fim da lista para o campo focado poder subir acima do teclado. */
export function bottomPaddingFor(keyboardPx: number, extra = 16): number {
  return keyboardPx > 0 ? Math.round(keyboardPx + extra) : 0;
}

/** Android com `adjustNothing` não informa o teclado: estima 40% da altura da tela. */
export function androidFallbackKeyboard(innerHeight: number): number {
  return Math.round(innerHeight * 0.4);
}
