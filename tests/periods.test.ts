import { describe, expect, it } from "vitest";
import { addUtcDays } from "@/domain/dates";
import { periodScore, selectBaseline } from "@/domain/periods";
import { rankScore } from "@/domain/score";

const today = "2026-12-12";

describe("snapshot deltas", () => {
  it("uses all time totals instead of a delta", () => {
    const current = { stars: 10, mergedPrs: 2, commits: 4, endorsements: 1, elo: 1200 };
    const scored = periodScore({
      period: "all",
      today,
      current,
      snapshots: [{ capturedOn: "2026-01-01", stars: 1, mergedPrs: 0, commits: 0 }],
    });
    expect(scored.score).toBe(rankScore(current));
    expect(scored.baselineOn).toBeNull();
    expect(scored.parts.stars).toBe(10);
  });

  it("subtracts the latest snapshot on or before the 7 day boundary", () => {
    const scored = periodScore({
      period: "7d",
      today,
      current: { stars: 12, mergedPrs: 3, commits: 9, endorsements: 0, elo: 1200 },
      snapshots: [
        { capturedOn: "2026-12-01", stars: 4, mergedPrs: 1, commits: 2 },
        { capturedOn: "2026-12-05", stars: 10, mergedPrs: 2, commits: 5 },
        { capturedOn: "2026-12-10", stars: 11, mergedPrs: 3, commits: 8 },
      ],
    });
    expect(addUtcDays(today, -7)).toBe("2026-12-05");
    expect(scored.baselineOn).toBe("2026-12-05");
    expect(scored.parts).toMatchObject({ stars: 2, mergedPrs: 1, commits: 4 });
    expect(scored.score).toBe(20 + 5 + 4);
  });

  it("does not treat pre-existing GitHub totals as new period activity", () => {
    const scored = periodScore({
      period: "7d",
      today,
      current: { stars: 101, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1200 },
      snapshots: [{ capturedOn: "2026-12-11", stars: 100, mergedPrs: 0, commits: 0 }],
    });
    expect(scored.baselineOn).toBe("2026-12-11");
    expect(scored.parts.stars).toBe(1);
    expect(scored.score).toBe(10);
  });

  it("contributes no GitHub points when nothing has been snapshotted", () => {
    const scored = periodScore({
      period: "30d",
      today,
      current: { stars: 50, mergedPrs: 4, commits: 8, endorsements: 2, elo: 1280 },
      snapshots: [],
    });
    expect(scored.parts.stars).toBe(0);
    expect(scored.parts.mergedPrs).toBe(0);
    expect(scored.parts.commits).toBe(0);
    expect(scored.score).toBe(2 * 3 + 40);
  });

  it("keeps live endorsements and ELO in every period", () => {
    const current = { stars: 10, mergedPrs: 0, commits: 0, endorsements: 4, elo: 1280 };
    const snapshots = [{ capturedOn: "2026-12-05", stars: 10, mergedPrs: 0, commits: 0 }];
    const week = periodScore({ period: "7d", today, current, snapshots });
    const year = periodScore({ period: "1y", today, current, snapshots });
    const all = periodScore({ period: "all", today, current, snapshots });
    expect(week.parts.endorsements).toBe(4);
    expect(year.parts.endorsements).toBe(4);
    expect(week.parts.elo).toBe(1280);
    expect(week.score).toBe(4 * 3 + 40);
    expect(all.score).toBe(100 + 4 * 3 + 40);
    expect(year.windowStart).toBe("2025-12-12");
  });

  it("allows a negative GitHub delta when stars fall", () => {
    const scored = periodScore({
      period: "7d",
      today,
      current: { stars: 1, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1200 },
      snapshots: [{ capturedOn: "2026-12-01", stars: 3, mergedPrs: 0, commits: 0 }],
    });
    expect(scored.score).toBe(-20);
  });

  it("selects the same baseline from the full history and from the two candidate rows", () => {
    const history = [
      { capturedOn: "2026-11-01", stars: 1 },
      { capturedOn: "2026-12-04", stars: 2 },
      { capturedOn: "2026-12-10", stars: 3 },
    ];
    const windowStart = "2026-12-05";
    const boundary = history.filter((row) => row.capturedOn <= windowStart).at(-1);
    const earliest = history[0];
    expect(selectBaseline(history, windowStart)).toEqual(selectBaseline([earliest, boundary].filter(Boolean) as typeof history, windowStart));
  });
});
