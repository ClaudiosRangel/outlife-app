import { describe, expect, it } from "vitest";
import { buildMapillaryUrl, parseMapillaryResponse } from "./mapillary";

describe("mapillary", () => {
  it("monta a consulta com longitude,latitude e raio limitado", () => {
    const u = new URL(buildMapillaryUrl(-22.5, -43.1, "TK", 5000));
    expect(u.searchParams.get("closeto")).toBe("-43.1,-22.5");
    expect(u.searchParams.get("radius")).toBe("200");
    expect(u.searchParams.get("access_token")).toBe("TK");
  });
  it("lê a primeira foto e ignora respostas vazias ou sem https", () => {
    expect(parseMapillaryResponse({ data: [] })).toBeNull();
    expect(parseMapillaryResponse(null)).toBeNull();
    expect(parseMapillaryResponse({ data: [{ id: "1", thumb_1024_url: "http://x/y.jpg" }] })).toBeNull();
    const p = parseMapillaryResponse({ data: [{ id: "9", thumb_1024_url: "https://x/y.jpg", compass_angle: 90 }] });
    expect(p).toEqual({ id: "9", url: "https://x/y.jpg", compass: 90, capturedAt: null });
  });
});
