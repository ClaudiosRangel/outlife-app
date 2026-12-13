// Guia de primeiro uso: 3 telas curtas + preparação (modalidade preferida,
// localização e notificações). Aparece uma vez para quem se cadastrou depois
// do lançamento do guia; qualquer um pode rever pelo Perfil.
import { useEffect, useState } from "react";
import { Bell, Check, MapPin, Route as RouteIcon, Siren, Users } from "lucide-react";
import { openNotificationSettings } from "@/lib/open-app-settings";
import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { getActivityIcon } from "@/lib/activity-icons";
import { FEATURED_ACTIVITY_CODES, getPreferredActivity, setPreferredActivity } from "@/lib/preferred-activity";
import { registerPushForCurrentPlatform } from "@/lib/push-registration";

const ICON_BY_CODE: Record<string, string> = {
  corrida: "run", caminhada: "walk", trilha: "trail", pedalada: "bike", natacao: "swim", voo_livre: "flight",
};

const SLIDES = [
  {
    icon: RouteIcon,
    title: "Grave suas aventuras",
    text: "Distância, tempo e o mapa do percurso, mesmo sem internet. Pode bloquear a tela que a gravação continua.",
  },
  {
    icon: Users,
    title: "Encontre trilhas e amigos perto de você",
    text: "Veja no mapa quem está em atividade agora, descubra destinos e converse com outros aventureiros.",
  },
  {
    icon: Siren,
    title: "Mais segurança na trilha",
    text: "Se precisar de ajuda, toque em SOS: todos os seus amigos são avisados e veem onde você está.",
  },
];

type PermState = "idle" | "asking" | "granted" | "denied";

export function OnboardingGuide({ onDone }: { onDone: (dontShowAgain: boolean) => void }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0); // 0..2 = telas, 3 = preparação
  const [modality, setModality] = useState<string | null>(() => getPreferredActivity());
  const [locState, setLocState] = useState<PermState>("idle");
  const [notifState, setNotifState] = useState<PermState>("idle");
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const finish = () => {
    if (modality) setPreferredActivity(modality);
    onDone(dontShowAgain);
  };

  const askLocation = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLocState("denied");
      return;
    }
    setLocState("asking");
    navigator.geolocation.getCurrentPosition(
      () => setLocState("granted"),
      (err) => setLocState(err.code === 1 ? "denied" : "granted"),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  };

  // Mostra o estado REAL da permissão de notificação: ao abrir o guia e ao
  // voltar das configurações do celular (quando a pessoa ligou por lá).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let alive = true;
    const check = async () => {
      try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const res = await PushNotifications.checkPermissions();
        if (!alive) return;
        if (res.receive === "granted") {
          setNotifState((prev) => {
            if (prev !== "granted") void registerPushForCurrentPlatform().catch(() => {});
            return "granted";
          });
        } else if (res.receive === "denied") {
          setNotifState((prev) => (prev === "asking" ? prev : "denied"));
        }
      } catch {
        /* ignora */
      }
    };
    void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const askNotifications = async () => {
    setNotifState("asking");
    try {
      if (Capacitor.isNativePlatform()) {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const res = await PushNotifications.requestPermissions();
        setNotifState(res.receive === "granted" ? "granted" : "denied");
        if (res.receive === "granted") void registerPushForCurrentPlatform().catch(() => {});
      } else if (typeof Notification !== "undefined") {
        const res = await Notification.requestPermission();
        setNotifState(res === "granted" ? "granted" : "denied");
      } else {
        setNotifState("denied");
      }
    } catch {
      setNotifState("denied");
    }
  };

  const shell = (children: React.ReactNode) => (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[3000] flex flex-col overflow-y-auto bg-background"
      style={{ paddingTop: "max(1rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="flex justify-end px-5">
        <button type="button" onClick={finish} className="px-2 py-2 text-sm font-semibold text-muted-foreground">
          Pular
        </button>
      </div>
      {children}
      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 px-5 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={dontShowAgain}
          onChange={(e) => setDontShowAgain(e.target.checked)}
          className="h-5 w-5 accent-[hsl(var(--primary))]"
        />
        Não mostrar mais este guia
      </label>
    </div>
  );

  if (step < SLIDES.length) {
    const s = SLIDES[step];
    const Icon = s.icon;
    return shell(
      <div className="flex flex-1 flex-col px-6">
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <span
            className={`grid h-32 w-32 place-items-center rounded-full ${step === 2 ? "bg-red-600 text-white" : "bg-primary/10 text-primary"}`}
          >
            <Icon size={60} />
          </span>
          <h1 className="mt-8 font-display text-3xl font-semibold leading-tight">{s.title}</h1>
          <p className="mt-3 max-w-xs text-base text-muted-foreground">{s.text}</p>
        </div>
        <div className="mb-4 flex justify-center gap-2">
          {SLIDES.map((_, i) => (
            <span key={i} className={`h-2 rounded-full transition-all ${i === step ? "w-6 bg-primary" : "w-2 bg-muted-foreground/30"}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setStep(step + 1)}
          className="w-full rounded-2xl bg-primary py-4 text-base font-semibold text-primary-foreground shadow-card active:scale-[0.99]"
        >
          Continuar
        </button>
      </div>,
    );
  }

  const permButton = (state: PermState, onClick: () => void, label: string, onOpenSettings?: () => void) => (
    <button
      type="button"
      onClick={state === "denied" && onOpenSettings ? onOpenSettings : onClick}
      disabled={state === "asking" || state === "granted"}
      className={`mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold ${
        state === "granted"
          ? "bg-green-600 text-white"
          : state === "denied"
            ? "border border-border bg-card text-muted-foreground"
            : "bg-primary text-primary-foreground"
      }`}
    >
      {state === "granted" ? <Check size={16} /> : null}
      {state === "granted"
        ? "Permitido"
        : state === "asking"
          ? "Aguardando…"
          : state === "denied" && onOpenSettings
            ? "⚙️ Abrir configurações do celular para permitir"
            : state === "denied"
              ? "Não permitido (dá para ativar depois nas configurações do celular)"
              : label}
    </button>
  );
  const settingsHint =
    notifState === "denied" ? (
      <p className="mt-2 text-xs text-muted-foreground">
        Na tela que abrir, ligue <b>Notificações</b> do OutVitar e volte para o app.
      </p>
    ) : null;

  return shell(
    <div className="flex flex-1 flex-col px-5">
      <h1 className="font-display text-2xl font-semibold">Vamos deixar tudo pronto</h1>

      <div className="mt-5 rounded-2xl bg-card p-4 shadow-card">
        <div className="text-sm font-semibold">1. O que você mais pratica?</div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {FEATURED_ACTIVITY_CODES.map((code) => {
            const { Icon } = getActivityIcon(ICON_BY_CODE[code] ?? "activity");
            const active = modality === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setModality(code)}
                className={`flex flex-col items-center gap-1 rounded-2xl border-2 py-3 ${
                  active ? "border-primary bg-primary/10" : "border-transparent bg-secondary"
                }`}
              >
                <Icon size={24} className="text-primary" aria-hidden />
                <span className="text-xs font-semibold">
                  {t(`activity.activityTypes.${code}`, { defaultValue: code })}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <MapPin size={16} className="text-primary" /> 2. Localização
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Para gravar o percurso e ver amigos e destinos perto de você.</p>
        {permButton(locState, askLocation, "Permitir localização")}
      </div>

      <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Bell size={16} className="text-primary" /> 3. Notificações
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Para saber de pedidos para seguir, mensagens e alertas de SOS.</p>
        {permButton(
        notifState,
        () => void askNotifications(),
        "Permitir notificações",
        Capacitor.isNativePlatform() ? () => void openNotificationSettings() : undefined,
      )}
      {settingsHint}
      </div>

      <div className="flex-1" />
      <button
        type="button"
        onClick={finish}
        className="mt-5 w-full rounded-2xl bg-primary py-4 text-base font-semibold text-primary-foreground shadow-card active:scale-[0.99]"
      >
        Começar
      </button>
    </div>,
  );
}
