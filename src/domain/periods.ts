import { addUtcDays } from "@/domain/dates";
import { rankScore, type ScoreParts } from "@/domain/score";

export const PERIODS = ["7d", "30d", "1y", "all"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_DAYS: Record<Exclude<Period, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "1y": 365,
};

export interface SnapshotPoint {
  capturedOn: string;
  stars: number;
  mergedPrs: number;
  commits: number;
}

export interface PeriodScore {
  score: number;
  baselineOn: string | null;
  windowStart: string | null;
  parts: ScoreParts;
}

/**
 * Stars, merged PRs, and commits in a period are the change since a nightly snapshot.
 * Endorsement points and the ELO term use the live values in every period, matching
 * UW GitRank (endorsements apply equally across all time windows, and ELO is a level).
 * GitHub will not replay history. If there is no snapshot, those GitHub points are 0
 * for the period. All time uses the latest fetched totals, not a delta.
 */
export function selectBaseline<T extends { capturedOn: string }>(
  snapshots: readonly T[],
  windowStart: string,
): T | null {
  let boundary: T | null = null;
  let earliest: T | null = null;
  for (const snapshot of snapshots) {
    if (!earliest || snapshot.capturedOn < earliest.capturedOn) {
      earliest = snapshot;
    }
    if (snapshot.capturedOn <= windowStart && (!boundary || snapshot.capturedOn > boundary.capturedOn)) {
      boundary = snapshot;
    }
  }
  return boundary ?? earliest;
}

export function periodScore(input: {
  period: Period;
  today: string;
  current: ScoreParts;
  snapshots: readonly SnapshotPoint[];
}): PeriodScore {
  if (input.period === "all") {
    return {
      score: rankScore(input.current),
      baselineOn: null,
      windowStart: null,
      parts: input.current,
    };
  }

  const windowStart = addUtcDays(input.today, -PERIOD_DAYS[input.period]);
  const baseline = selectBaseline(input.snapshots, windowStart);
  const parts: ScoreParts = {
    stars: baseline ? input.current.stars - baseline.stars : 0,
    mergedPrs: baseline ? input.current.mergedPrs - baseline.mergedPrs : 0,
    commits: baseline ? input.current.commits - baseline.commits : 0,
    endorsements: input.current.endorsements,
    elo: input.current.elo,
  };
  return {
    score: rankScore(parts),
    baselineOn: baseline?.capturedOn ?? null,
    windowStart,
    parts,
  };
}

export function parsePeriod(value: string | null): Period {
  if (value === null || value === "" || value === "all") return "all";
  if (value === "7d" || value === "30d" || value === "1y") return value;
  throw new Error("bad_period");
}
