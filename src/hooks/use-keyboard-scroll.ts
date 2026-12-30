import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { androidFallbackKeyboard, bottomPaddingFor, keyboardHeightFrom } from "@/lib/keyboard-inset";

/**
 * No app nativo o teclado é um overlay: não redimensiona a página (que é
 * `position: fixed`). Um campo no fim de uma lista (ex.: comentar numa
 * publicação) ficava ESCONDIDO atrás do teclado e a pessoa digitava sem ver
 * o texto.
 *
 * Solução: ao focar um campo dentro da área rolável, mede a altura do teclado
 * (`visualViewport` no iPhone; estimativa de 40% no Android, que não informa),
 * dá ao contêiner um espaço extra igual no fim e rola o campo para ficar
 * acima do teclado. Ao sair do campo, o espaço some.
 *
 * Só ativo em plataforma nativa (Capacitor).
 */
export function useKeyboardScroll() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const isAndroid = Capacitor.getPlatform() === "android";
    const container = () => document.getElementById("app-scroll-container");
    let focused: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timer2: ReturnType<typeof setTimeout> | undefined;

    const insideScroll = (el: HTMLElement | null) => !!el && !!container()?.contains(el);

    const measure = (): number => {
      const vv = window.visualViewport;
      let kb = vv
        ? keyboardHeightFrom({ innerHeight: window.innerHeight, vvHeight: vv.height, vvOffsetTop: vv.offsetTop })
        : 0;
      if (kb === 0 && isAndroid && focused) kb = androidFallbackKeyboard(window.innerHeight);
      return kb;
    };

    const apply = (kb: number) => {
      const c = container();
      if (!c) return;
      c.style.paddingBottom = insideScroll(focused) ? (bottomPaddingFor(kb) ? `${bottomPaddingFor(kb)}px` : "") : "";
    };

    const reveal = () => {
      if (!focused || !document.contains(focused)) return;
      apply(measure());
      focused.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      focused = target;
      clearTimeout(timer);
      clearTimeout(timer2);
      // O teclado leva ~300 ms para abrir; confere de novo depois, quando já terminou.
      timer = setTimeout(reveal, 350);
      timer2 = setTimeout(reveal, 900);
    };

    const onFocusOut = () => {
      focused = null;
      clearTimeout(timer);
      clearTimeout(timer2);
      timer = setTimeout(() => {
        if (!focused) apply(0);
      }, 150);
    };

    const onViewportChange = () => {
      if (focused) apply(measure());
    };

    document.addEventListener("focusin", onFocusIn, { passive: true });
    document.addEventListener("focusout", onFocusOut, { passive: true });
    window.visualViewport?.addEventListener("resize", onViewportChange);
    return () => {
      clearTimeout(timer);
      clearTimeout(timer2);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      const c = container();
      if (c) c.style.paddingBottom = "";
    };
  }, []);
}
