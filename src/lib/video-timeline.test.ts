import { describe, expect, it } from "vitest";
import { videoTimelineAt } from "./activity-video-export";

describe("videoTimelineAt", () => {
  it("sem fotos, o progresso segue os frames", () => {
    expect(videoTimelineAt(0, 100, [], 48).progress).toBe(0);
    expect(videoTimelineAt(50, 100, [], 48).progress).toBe(0.5);
    expect(videoTimelineAt(150, 100, [], 48).progress).toBe(1);
  });

  it("para na foto e depois continua de onde parou", () => {
    const at = (f: number) => videoTimelineAt(f, 100, [0.5], 20);
    expect(at(49)).toEqual({ progress: 0.49, photo: null, t: 0 });
    expect(at(50).photo).toBe(0);
    expect(at(50).progress).toBe(0.5);
    expect(at(69).photo).toBe(0);
    expect(at(70)).toEqual({ progress: 0.5, photo: null, t: 0 });
    expect(at(120).progress).toBe(1);
  });

  it("duas fotos no mesmo ponto aparecem uma após a outra", () => {
    const at = (f: number) => videoTimelineAt(f, 100, [0.3, 0.3], 10);
    expect(at(30).photo).toBe(0);
    expect(at(40).photo).toBe(1);
    expect(at(50).photo).toBe(null);
    expect(at(50).progress).toBe(0.3);
  });
});
