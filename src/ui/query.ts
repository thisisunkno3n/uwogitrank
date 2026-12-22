export const PERIODS = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "1y", label: "1 year" },
  { id: "all", label: "All time" },
] as const;

export function boardHref(next: { period: string; faculty: string; program: string }): string {
  const params = new URLSearchParams();
  if (next.period && next.period !== "all") params.set("period", next.period);
  if (next.faculty) params.set("faculty", next.faculty);
  if (next.program) params.set("program", next.program);
  const query = params.toString();
  return query ? `/leaderboard?${query}` : "/leaderboard";
}

export function leaderboardPath(period: string | null, faculty: string | null, program: string | null): string {
  const params = new URLSearchParams();
  if (period) params.set("period", period);
  if (faculty) params.set("faculty", faculty);
  if (program) params.set("program", program);
  const query = params.toString();
  return query ? `/api/leaderboard?${query}` : "/api/leaderboard";
}
