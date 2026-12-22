export interface RepoJson {
  fork?: boolean;
  private?: boolean;
  visibility?: string;
  stargazers_count?: number;
}

export interface CommitRepoJson {
  repository?: { stargazerCount?: number; isPrivate?: boolean };
  contributions?: { totalCount?: number };
}

export function sumOwnedPublicStars(repos: readonly RepoJson[]): number {
  let stars = 0;
  for (const repo of repos) {
    if (repo.private === true || repo.visibility === "private" || repo.fork === true) continue;
    const count = repo.stargazers_count ?? 0;
    if (Number.isFinite(count) && count > 0) stars += Math.floor(count);
  }
  return stars;
}

export function sumQualifyingCommits(windows: readonly (readonly CommitRepoJson[])[]): {
  commits: number;
  capped: boolean;
} {
  let commits = 0;
  let capped = false;
  for (const window of windows) {
    if (window.length >= 100) capped = true;
    for (const row of window) {
      if (row.repository?.isPrivate === true) continue;
      const stars = row.repository?.stargazerCount ?? 0;
      if (!Number.isFinite(stars) || stars < 3) continue;
      const count = row.contributions?.totalCount ?? 0;
      if (Number.isFinite(count) && count > 0) commits += Math.floor(count);
    }
  }
  return { commits, capped };
}

export function readMergedPrTotal(totalCount: number): { count: number; capped: boolean } {
  if (!Number.isFinite(totalCount) || totalCount < 0) {
    throw new Error("GitHub search count was invalid.");
  }
  const count = Math.floor(totalCount);
  return { count, capped: count >= 1000 };
}

export function nextPageUrl(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function readSearchTotal(payload: unknown): { count: number; capped: boolean } {
  if (!payload || typeof payload !== "object" || !("total_count" in payload)) {
    throw new Error("GitHub search payload was missing a count.");
  }
  const total = (payload as { total_count: unknown }).total_count;
  if (typeof total !== "number") throw new Error("GitHub search count was invalid.");
  return readMergedPrTotal(total);
}

export function readCommitWindow(payload: unknown): CommitRepoJson[] {
  if (!payload || typeof payload !== "object") {
    throw new Error("GitHub GraphQL payload was empty.");
  }
  const body = payload as {
    errors?: unknown;
    data?: { user?: { contributionsCollection?: { commitContributionsByRepository?: unknown } } | null };
  };
  if (body.errors) throw new Error("GitHub GraphQL returned an error.");
  if (!body.data?.user) throw new Error("GitHub user not found.");
  const rows = body.data.user.contributionsCollection?.commitContributionsByRepository;
  if (!Array.isArray(rows)) throw new Error("GitHub commit contributions were missing.");
  return rows as CommitRepoJson[];
}
