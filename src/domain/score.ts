export const STAR_WEIGHT = 10;
export const MERGED_PR_WEIGHT = 5;
export const COMMIT_WEIGHT = 1;
export const ENDORSEMENT_WEIGHT = 3;
export const ELO_BASE = 1200;
export const ELO_WEIGHT = 0.5;

export interface ScoreParts {
  stars: number;
  mergedPrs: number;
  commits: number;
  endorsements: number;
  elo: number;
}

/**
 * rankScore = stars * 10 + mergedPRs * 5 + commits * 1 + endorsements * 3 + (ELO - 1200) * 0.5
 * Copied from the UW GitRank about page.
 */
export function rankScore(parts: ScoreParts): number {
  const raw =
    parts.stars * STAR_WEIGHT +
    parts.mergedPrs * MERGED_PR_WEIGHT +
    parts.commits * COMMIT_WEIGHT +
    parts.endorsements * ENDORSEMENT_WEIGHT +
    (parts.elo - ELO_BASE) * ELO_WEIGHT;
  return Math.round(raw * 1000) / 1000;
}
