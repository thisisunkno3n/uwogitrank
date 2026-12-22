export const ELO_START = 1200;
export const ELO_K = 32;

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

export function updateElo(
  ratingA: number,
  ratingB: number,
  aWon: boolean,
  k: number = ELO_K,
): { a: number; b: number } {
  const expectedA = expectedScore(ratingA, ratingB);
  const expectedB = 1 - expectedA;
  const scoreA = aWon ? 1 : 0;
  const scoreB = aWon ? 0 : 1;
  return {
    a: Math.round(ratingA + k * (scoreA - expectedA)),
    b: Math.round(ratingB + k * (scoreB - expectedB)),
  };
}
