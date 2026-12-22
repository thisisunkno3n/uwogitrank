import { describe, expect, it } from "vitest";
import { rankScore } from "@/domain/score";

describe("rankScore", () => {
  it("matches the UW GitRank about page example", () => {
    expect(
      rankScore({
        stars: 842,
        mergedPrs: 37,
        commits: 1204,
        endorsements: 12,
        elo: 1280,
      }),
    ).toBe(9885);
  });

  it("uses the published weights", () => {
    expect(rankScore({ stars: 1, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1200 })).toBe(10);
    expect(rankScore({ stars: 0, mergedPrs: 1, commits: 0, endorsements: 0, elo: 1200 })).toBe(5);
    expect(rankScore({ stars: 0, mergedPrs: 0, commits: 1, endorsements: 0, elo: 1200 })).toBe(1);
    expect(rankScore({ stars: 0, mergedPrs: 0, commits: 0, endorsements: 1, elo: 1200 })).toBe(3);
    expect(rankScore({ stars: 0, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1200 })).toBe(0);
    expect(rankScore({ stars: 0, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1280 })).toBe(40);
    expect(rankScore({ stars: 0, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1100 })).toBe(-50);
  });
});
