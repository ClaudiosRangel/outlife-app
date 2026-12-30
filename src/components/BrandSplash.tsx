import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import logoOutvitar from "@/assets/logo-outvitar.png";
import bandeira from "@/assets/bandeira-outvitar.jpg";
import { FlagWave } from "@/components/FlagWave";

/**
 * Splash de marca em React — cobre a tela ao abrir o app com a bandeira do
 * OutVitar ondulando sobre o fundo verde da marca, e some suavemente em ~2,8 s
 * (ou ao tocar na tela).
 *
 * A splash NATIVA (verde + logo, imagem estática) cobre o boot; quando o React
 * monta, este componente assume. Se a bandeira não carregar, mostra o layout
 * antigo (logo + slogan).
 *
 * Só é exibido uma vez por carga do app (não a cada navegação).
 */
export function BrandSplash() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(true);
  const [fadingOut, setFadingOut] = useState(false);
  const [flagReady, setFlagReady] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFadingOut(true), 2300);
    const hideTimer = setTimeout(() => setVisible(false), 2800);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  const skip = () => {
    setFadingOut(true);
    setTimeout(() => setVisible(false), 350);
  };

  return (
    <div
      onClick={skip}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-gradient-forest transition-opacity duration-500 ${
        fadingOut ? "opacity-0" : "opacity-100"
      }`}
      aria-hidden="true"
    >
      {/* A bandeira carrega escondida; quando pronta, entra no lugar do logo. */}
      <div className={flagReady ? "" : "pointer-events-none absolute opacity-0"}>
        <div className="pl-3">
          <FlagWave src={bandeira} onReady={() => setFlagReady(true)} />
        </div>
      </div>
      {!flagReady && (
        <>
          <img
            src={logoOutvitar}
            alt="OutVitar"
            className="w-48 max-w-[60vw] object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)] animate-float-up"
            width={512}
            height={512}
          />
          <p className="mt-6 px-8 text-center font-display text-lg font-semibold uppercase tracking-wide text-white/95">
            {t("brand.slogan")}
          </p>
          <p className="mt-2 text-[11px] uppercase tracking-[0.3em] text-white/60">OutVitar</p>
        </>
      )}
    </div>
  );
}
