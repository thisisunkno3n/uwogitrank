import {
  COMMIT_WEIGHT,
  ELO_BASE,
  ELO_WEIGHT,
  ENDORSEMENT_WEIGHT,
  MERGED_PR_WEIGHT,
  STAR_WEIGHT,
} from "@/domain/score";
import type { ScoreBreakdown } from "@/ui/types";

export interface ScoreLine {
  id: "stars" | "mergedPrs" | "commits" | "endorsements" | "elo";
  label: string;
  count: number;
  rule: string;
  points: number;
  explain: string;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** One line per input to rankScore, using the same weights as the server. */
export function scoreLines(breakdown: ScoreBreakdown): ScoreLine[] {
  return [
    {
      id: "stars",
      label: "stars",
      count: breakdown.stars,
      rule: `× ${STAR_WEIGHT}`,
      points: round(breakdown.stars * STAR_WEIGHT),
      explain: "Stars on public repos you own. Forks do not count.",
    },
    {
      id: "mergedPrs",
      label: "merged prs",
      count: breakdown.mergedPrs,
      rule: `× ${MERGED_PR_WEIGHT}`,
      points: round(breakdown.mergedPrs * MERGED_PR_WEIGHT),
      explain: "Pull requests you wrote that were merged into any public repo.",
    },
    {
      id: "commits",
      label: "commits",
      count: breakdown.commits,
      rule: `× ${COMMIT_WEIGHT}`,
      points: round(breakdown.commits * COMMIT_WEIGHT),
      explain: "Commits GitHub credits to you in public repos with 3 or more stars.",
    },
    {
      id: "endorsements",
      label: "endorsements",
      count: breakdown.endorsements,
      rule: `× ${ENDORSEMENT_WEIGHT}`,
      points: round(breakdown.endorsements * ENDORSEMENT_WEIGHT),
      explain: "One per verified student who endorses you. You cannot endorse yourself.",
    },
    {
      id: "elo",
      label: "elo",
      count: breakdown.elo,
      rule: `(elo - ${ELO_BASE}) × ${ELO_WEIGHT}`,
      points: round((breakdown.elo - ELO_BASE) * ELO_WEIGHT),
      explain: `Head to head rating. Everyone starts at ${ELO_BASE}, which adds 0 points.`,
    },
  ];
}

export function scoreTotal(lines: readonly ScoreLine[]): number {
  return round(lines.reduce((sum, line) => sum + line.points, 0));
}
