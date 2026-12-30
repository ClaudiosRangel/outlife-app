import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { chooseInstagramRoute, cleanAppId, isValidFacebookAppId } from "./instagram-share";

describe("App ID", () => {
  it("aceita só dígitos de 8 a 20", () => {
    expect(isValidFacebookAppId("123456789012345")).toBe(true);
    expect(isValidFacebookAppId(" 123456789012345 ")).toBe(true);
    expect(isValidFacebookAppId("1234567")).toBe(false);
    expect(isValidFacebookAppId("12345678abc")).toBe(false);
    expect(isValidFacebookAppId("")).toBe(false);
    expect(isValidFacebookAppId(null)).toBe(false);
    expect(cleanAppId(" 123456789 ")).toBe("123456789");
    expect(cleanAppId("abc")).toBeNull();
  });
  it("cleanAppId nunca devolve algo com caracteres perigosos para a URL/intent", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const v = cleanAppId(s);
        if (v !== null) expect(v).toMatch(/^\d{8,20}$/);
      }),
    );
  });
});

describe("chooseInstagramRoute", () => {
  const base = { native: true, platform: "ios", appId: "123456789012345", mime: "video/mp4" };
  it("fora do app nativo usa o menu do sistema", () => {
    expect(chooseInstagramRoute({ ...base, native: false })).toEqual({ via: "system", reason: "web" });
  });
  it("sem App ID válido usa o menu do sistema", () => {
    expect(chooseInstagramRoute({ ...base, appId: null })).toEqual({ via: "system", reason: "sem-app-id" });
    expect(chooseInstagramRoute({ ...base, appId: "xx" })).toEqual({ via: "system", reason: "sem-app-id" });
  });
  it("vídeo WebM no Android vai pelo menu (Instagram não aceita WebM)", () => {
    expect(chooseInstagramRoute({ ...base, platform: "android", mime: "video/webm" })).toEqual({
      via: "system",
      reason: "webm-android",
    });
  });
  it("vídeo MP4 e imagens vão direto para Stories", () => {
    expect(chooseInstagramRoute(base)).toEqual({ via: "stories", asset: "background", mediaKind: "video" });
    expect(chooseInstagramRoute({ ...base, platform: "android", mime: "video/mp4" })).toEqual({
      via: "stories",
      asset: "background",
      mediaKind: "video",
    });
    expect(chooseInstagramRoute({ ...base, mime: "image/webp" })).toEqual({
      via: "stories",
      asset: "background",
      mediaKind: "image",
    });
    expect(chooseInstagramRoute({ ...base, mime: "image/png", transparent: true })).toEqual({
      via: "stories",
      asset: "sticker",
      mediaKind: "image",
    });
  });
});
