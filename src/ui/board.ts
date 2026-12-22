import type { LeaderboardResponse, LeaderboardRow, MyAccount, NamedSlug } from "@/ui/types";

export type Viewer =
  | { state: "loading" }
  | { state: "signedOut" }
  | { state: "signedIn"; me: MyAccount }
  | { state: "unknown"; error?: unknown };

export type Standing =
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "unverified"; login: string }
  | { kind: "ranked"; login: string; rank: number; total: number; score: number }
  | { kind: "outside"; login: string; filtered: boolean };

export function normalizeQuery(query: string): string {
  return query.trim().replace(/^@/, "").toLowerCase();
}

export function matchesQuery(row: LeaderboardRow, query: string): boolean {
  const needle = normalizeQuery(query);
  if (!needle) return true;
  const login = row.contributor.login.toLowerCase();
  const name = row.contributor.displayName?.toLowerCase() ?? "";
  return login.includes(needle) || name.includes(needle);
}

export function filterRows(rows: readonly LeaderboardRow[], query: string): LeaderboardRow[] {
  return rows.filter((row) => matchesQuery(row, query));
}

export function sameLogin(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export function findRow(rows: readonly LeaderboardRow[], login: string | null | undefined): LeaderboardRow | null {
  if (!login) return null;
  return rows.find((row) => sameLogin(row.contributor.login, login)) ?? null;
}

/** Mark the rows the signed-in student endorsed. The API sends everyone the same rows. */
export function withMyEndorsements<T extends LeaderboardRow>(rows: readonly T[], me: MyAccount | null): T[] {
  const mine = new Set((me?.endorsed ?? []).map((login) => login.toLowerCase()));
  return rows.map((row) => {
    const endorsedByMe = mine.has(row.contributor.login.toLowerCase());
    return endorsedByMe === row.endorse.endorsedByMe ? row : { ...row, endorse: { ...row.endorse, endorsedByMe } };
  });
}

/**
 * Filter a full board the way the API does, to show while the API answers. Null when nothing
 * matches: a typed URL can use a name only the server knows, so an empty guess could be wrong.
 */
export function narrowBoard(board: LeaderboardResponse, faculty: string, program: string): LeaderboardResponse | null {
  const has = (wanted: string, ...items: (NamedSlug | null | undefined)[]) => !wanted || items.some((item) => item?.slug === wanted);
  const rows = board.rows
    .filter((row) => has(faculty, row.faculty, row.secondaryFaculty) && has(program, row.program, row.secondaryProgram))
    .map((row, index) => ({ ...row, rank: index + 1 }));
  return rows.length > 0 ? { ...board, faculty: faculty || null, program: program || null, rows } : null;
}

export function hasFilters(view: { period: string; faculty: string; program: string }): boolean {
  return (view.period !== "" && view.period !== "all") || view.faculty !== "" || view.program !== "";
}

/** Where the viewer sits in the rows the API returned for this view. */
export function standing(
  viewer: Viewer,
  rows: readonly LeaderboardRow[] | null,
  filtered: boolean,
): Standing | null {
  if (viewer.state === "loading") return { kind: "loading" };
  if (viewer.state === "unknown") return null;
  if (viewer.state === "signedOut") return { kind: "signedOut" };
  const { me } = viewer;
  if (!me.verified || !me.onboarding?.completed) return { kind: "unverified", login: me.login };
  if (!rows) return { kind: "loading" };
  const row = findRow(rows, me.login);
  if (!row) return { kind: "outside", login: me.login, filtered };
  return { kind: "ranked", login: me.login, rank: row.rank, total: rows.length, score: row.score };
}

/**
 * The top three go on the podium and the list starts at rank 4.
 * A search shows every match in the list so results read the same way.
 */
export function splitPodium(
  rows: readonly LeaderboardRow[],
  query: string,
): { podium: LeaderboardRow[]; rest: LeaderboardRow[] } {
  if (normalizeQuery(query)) return { podium: [], rest: filterRows(rows, query) };
  return { podium: rows.slice(0, 3), rest: rows.slice(3) };
}

export type EmptyKind = "none" | "board" | "filters" | "search";

export function emptyKind(input: { rows: number; shown: number; filtered: boolean; query: string }): EmptyKind {
  if (input.rows === 0) return input.filtered ? "filters" : "board";
  if (input.shown === 0 && normalizeQuery(input.query)) return "search";
  return "none";
}
