import { isGitHubLogin } from "@/domain/login";
import { nextPageUrl, readCommitWindow, readSearchTotal, sumOwnedPublicStars, sumQualifyingCommits, type RepoJson } from "@/github/parse";
import { chunksReach, yearChunks } from "@/github/windows";

export interface PublicGitHubStats {
  stars: number;
  mergedPrs: number;
  commits: number;
  starsCapped: boolean;
  mergedPrsCapped: boolean;
  commitsCapped: boolean;
}

export interface GitHubPublicClient {
  fetchPublicStats(login: string): Promise<PublicGitHubStats>;
}

export class GitHubApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GitHubApiError";
  }
}

const COMMIT_QUERY = `
  query ($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        commitContributionsByRepository(maxRepositories: 100) {
          repository {
            stargazerCount
            isPrivate
          }
          contributions {
            totalCount
          }
        }
      }
    }
  }
`;

function assertApiUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname !== "api.github.com") {
    throw new GitHubApiError("Refused a non GitHub URL.", 0);
  }
  return url.toString();
}

export function createGitHubClient(options: {
  token: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  maxRepoPages?: number;
  pauseMs?: number;
}): GitHubPublicClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const maxRepoPages = options.maxRepoPages ?? 30;
  const pauseMs = options.pauseMs ?? 0;
  const token = options.token;

  async function request(url: string, init?: { method?: string; body?: string }): Promise<{ status: number; headers: Headers; json: unknown }> {
    const target = assertApiUrl(url);
    const response = await fetchImpl(target, {
      method: init?.method ?? "GET",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "user-agent": "uwogitrank",
        "x-github-api-version": "2022-11-28",
        ...(init?.body ? { "content-type": "application/json" } : {}),
      },
      body: init?.body,
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 403 || response.status === 429) {
      await response.body?.cancel();
      throw new GitHubApiError("GitHub rate limit reached.", response.status);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new GitHubApiError(`GitHub responded with status ${response.status}.`, response.status);
    }
    return { status: response.status, headers: response.headers, json: await response.json() };
  }

  return {
    async fetchPublicStats(login: string): Promise<PublicGitHubStats> {
      if (!token) throw new GitHubApiError("GITHUB_TOKEN is not set.", 0);
      if (!isGitHubLogin(login)) throw new GitHubApiError("That GitHub login is not valid.", 400);

      const profile = await request(`https://api.github.com/users/${encodeURIComponent(login)}`);
      const createdRaw = (profile.json as { created_at?: unknown }).created_at;
      if (typeof createdRaw !== "string") throw new GitHubApiError("GitHub user payload was missing created_at.", 502);
      const createdAt = new Date(createdRaw);
      if (Number.isNaN(createdAt.getTime())) throw new GitHubApiError("GitHub user created_at was invalid.", 502);

      const repos: RepoJson[] = [];
      let starsCapped = false;
      let pageUrl: string | null = `https://api.github.com/users/${encodeURIComponent(login)}/repos?per_page=100&type=owner&page=1`;
      let pages = 0;
      while (pageUrl && pages < maxRepoPages) {
        const page = await request(pageUrl);
        pages += 1;
        if (!Array.isArray(page.json)) throw new GitHubApiError("GitHub repo list was invalid.", 502);
        repos.push(...(page.json as RepoJson[]));
        const next = nextPageUrl(page.headers.get("link"));
        if (next && pages >= maxRepoPages) {
          starsCapped = true;
          pageUrl = null;
        } else {
          pageUrl = next;
        }
      }

      if (pauseMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
      const searchUrl = `https://api.github.com/search/issues?per_page=1&q=${encodeURIComponent(`author:${login} is:pr is:merged is:public`)}`;
      const search = await request(searchUrl);
      const merged = readSearchTotal(search.json);

      const moment = now();
      const chunks = yearChunks(createdAt, moment);
      const windows = [];
      for (const chunk of chunks) {
        const graphql = await request("https://api.github.com/graphql", {
          method: "POST",
          body: JSON.stringify({
            query: COMMIT_QUERY,
            variables: { login, from: chunk.from.toISOString(), to: chunk.to.toISOString() },
          }),
        });
        windows.push(readCommitWindow(graphql.json));
      }
      const commitTotals = sumQualifyingCommits(windows);
      const commitsCapped = commitTotals.capped || (chunks.length > 0 && !chunksReach(chunks, moment));

      return {
        stars: sumOwnedPublicStars(repos),
        mergedPrs: merged.count,
        commits: commitTotals.commits,
        starsCapped,
        mergedPrsCapped: merged.capped,
        commitsCapped,
      };
    },
  };
}
