import { describe, expect, it } from "vitest";
import { ELO_K, ELO_START, expectedScore, updateElo } from "@/domain/elo";

describe("ELO", () => {
  it("starts at 1200 with K = 32", () => {
    expect(ELO_START).toBe(1200);
    expect(ELO_K).toBe(32);
  });

  it("moves an even battle by half of K", () => {
    expect(expectedScore(1200, 1200)).toBeCloseTo(0.5);
    expect(updateElo(1200, 1200, true)).toEqual({ a: 1216, b: 1184 });
    expect(updateElo(1200, 1200, false)).toEqual({ a: 1184, b: 1216 });
  });

  it("rounds the published update formula", () => {
    const rawA = 1400 + ELO_K * (1 - expectedScore(1400, 1200));
    const rawB = 1200 + ELO_K * (0 - expectedScore(1200, 1400));
    const next = updateElo(1400, 1200, true);
    expect(next.a).toBe(Math.round(rawA));
    expect(next.b).toBe(Math.round(rawB));
    expect(next.a - 1400).toBeLessThan(16);
  });
});
