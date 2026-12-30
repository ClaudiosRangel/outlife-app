// Postar direto no Instagram (editor de Stories já com a imagem/vídeo
// carregado). Android: intent "com.instagram.share.ADD_TO_STORY". iPhone:
// "instagram-stories://share" + área de transferência. Exige o Facebook App ID
// do OutVitar (configurado em Administração → Conteúdo; ou VITE_FACEBOOK_APP_ID).
// Sem o ID, ou sem o Instagram instalado, cai para o menu normal de compartilhar.
//
// Funções de decisão são PURAS e testadas; o envio chama o plugin nativo.
import { Capacitor } from "@capacitor/core";
import { useQuery } from "@tanstack/react-query";
import { fetchAppContent } from "@/lib/api";
import { NativeShare } from "@/lib/native-share";

export const INSTAGRAM_APP_ID_KEY = "instagram.app_id";

/** App ID do Facebook: só dígitos, de 8 a 20. */
export function isValidFacebookAppId(value: string | null | undefined): boolean {
  return typeof value === "string" && /^\d{8,20}$/.test(value.trim());
}

export function cleanAppId(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  return isValidFacebookAppId(v) ? v : null;
}

export type InstagramRoute =
  | { via: "stories"; asset: "background" | "sticker"; mediaKind: "video" | "image" }
  | { via: "system"; reason: "web" | "sem-app-id" | "webm-android" };

/**
 * Decide como compartilhar:
 * - fora do app nativo: menu do sistema;
 * - sem App ID válido: menu do sistema;
 * - vídeo WebM no Android (o Instagram não aceita WebM): menu do sistema;
 * - senão: direto para o editor de Stories.
 */
export function chooseInstagramRoute(input: {
  native: boolean;
  platform: string;
  appId: string | null;
  mime: string;
  transparent?: boolean;
}): InstagramRoute {
  if (!input.native) return { via: "system", reason: "web" };
  if (!cleanAppId(input.appId)) return { via: "system", reason: "sem-app-id" };
  const isVideo = input.mime.startsWith("video/");
  if (isVideo && input.platform === "android" && input.mime.includes("webm")) {
    return { via: "system", reason: "webm-android" };
  }
  if (isVideo) return { via: "stories", asset: "background", mediaKind: "video" };
  return { via: "stories", asset: input.transparent ? "sticker" : "background", mediaKind: "image" };
}

/** Instagram só aceita JPEG/PNG como imagem: converte WebP etc. pelo canvas. */
export async function toInstagramImage(blob: Blob, transparent: boolean): Promise<Blob> {
  const wantType = transparent ? "image/png" : "image/jpeg";
  if (blob.type === wantType) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Não foi possível preparar a imagem."));
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a imagem.");
    if (!transparent) {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível preparar a imagem."))), wantType, 0.92),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result ?? "");
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(blob);
  });
}

/** O Instagram não está instalado (ou o aparelho não o encontrou). */
export class InstagramUnavailableError extends Error {}

/**
 * Envia para o editor de Stories do Instagram. Lança `InstagramUnavailableError`
 * quando não dá (o chamador então usa o menu normal de compartilhar).
 */
export async function shareToInstagramStories(input: {
  blob: Blob;
  appId: string;
  asset: "background" | "sticker";
  mediaKind: "video" | "image";
}): Promise<void> {
  const appId = cleanAppId(input.appId);
  if (!appId) throw new InstagramUnavailableError("App ID inválido.");
  const ext = input.mediaKind === "video" ? "mp4" : input.blob.type === "image/png" ? "png" : "jpg";
  try {
    await NativeShare.shareToInstagramStories({
      data: await blobToBase64(input.blob),
      fileName: `outvitar-instagram.${ext}`,
      mimeType: input.blob.type || (input.mediaKind === "video" ? "video/mp4" : "image/jpeg"),
      appId,
      asset: input.asset,
      mediaKind: input.mediaKind,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new InstagramUnavailableError(msg);
  }
}

/** App ID configurado (Administração) ou, na falta dele, o do ambiente. */
export function useInstagramAppId(): string | null {
  const { data } = useQuery({
    queryKey: ["app-content"],
    queryFn: fetchAppContent,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const fromAdmin = cleanAppId(data?.[INSTAGRAM_APP_ID_KEY]);
  if (fromAdmin) return fromAdmin;
  return cleanAppId(import.meta.env.VITE_FACEBOOK_APP_ID as string | undefined);
}

/**
 * Compartilha no Instagram com plano B: tenta o editor de Stories e, se não
 * der, devolve "system" para o chamador abrir o menu normal.
 */
export async function postToInstagram(input: {
  blob: Blob;
  appId: string | null;
  transparent?: boolean;
}): Promise<"stories" | { fallback: Extract<InstagramRoute, { via: "system" }>["reason"] | "instagram-indisponivel" }> {
  const route = chooseInstagramRoute({
    native: Capacitor.isNativePlatform(),
    platform: Capacitor.getPlatform(),
    appId: input.appId,
    mime: input.blob.type,
    transparent: input.transparent,
  });
  if (route.via === "system") return { fallback: route.reason };
  try {
    const blob =
      route.mediaKind === "image" ? await toInstagramImage(input.blob, route.asset === "sticker") : input.blob;
    await shareToInstagramStories({ blob, appId: input.appId as string, asset: route.asset, mediaKind: route.mediaKind });
    return "stories";
  } catch (e) {
    if (e instanceof InstagramUnavailableError) return { fallback: "instagram-indisponivel" };
    throw e;
  }
}
