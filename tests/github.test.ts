import { describe, expect, it } from "vitest";
import { createGitHubClient } from "@/github/client";
import { readMergedPrTotal, sumOwnedPublicStars, sumQualifyingCommits } from "@/github/parse";
import { chunksReach, yearChunks } from "@/github/windows";

describe("GitHub public stats", () => {
  it("counts owned public stars, merged public PRs, and commits in public repos with 3 or more stars", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      expect(url).not.toContain("secret-token");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret-token");
      if (url.includes("/repos")) {
        return jsonResponse([
          { fork: false, private: false, stargazers_count: 4 },
          { fork: true, stargazers_count: 100 },
          { private: true, stargazers_count: 50 },
          { visibility: "private", stargazers_count: 7 },
          { fork: false, stargazers_count: 1 },
        ]);
      }
      if (url.includes("/users/octocat")) return jsonResponse({ created_at: "2026-01-01T00:00:00Z" });
      if (url.includes("/search/issues")) return jsonResponse({ total_count: 3 });
      if (url.includes("/graphql")) {
        return jsonResponse({
          data: {
            user: {
              contributionsCollection: {
                commitContributionsByRepository: [
                  { repository: { stargazerCount: 2, isPrivate: false }, contributions: { totalCount: 10 } },
                  { repository: { stargazerCount: 3, isPrivate: true }, contributions: { totalCount: 8 } },
                  { repository: { stargazerCount: 5, isPrivate: false }, contributions: { totalCount: 4 } },
                ],
              },
            },
          },
        });
      }
      throw new Error(url);
    };
    const client = createGitHubClient({
      token: "secret-token",
      fetchImpl,
      now: () => new Date("2026-06-01T00:00:00.000Z"),
      pauseMs: 0,
    });
    await expect(client.fetchPublicStats("octocat")).resolves.toEqual({
      stars: 5,
      mergedPrs: 3,
      commits: 4,
      starsCapped: false,
      mergedPrsCapped: false,
      commitsCapped: false,
    });
  });

  it("flags the search cap and a full commit window", () => {
    expect(readMergedPrTotal(1000)).toEqual({ count: 1000, capped: true });
    const commits = sumQualifyingCommits([Array.from({ length: 100 }, () => ({ repository: { stargazerCount: 3, isPrivate: false }, contributions: { totalCount: 1 } }))]);
    expect(commits).toEqual({ commits: 100, capped: true });
    expect(sumOwnedPublicStars([])).toBe(0);
  });

  it("splits commit history into non overlapping chunks under a year", () => {
    const chunks = yearChunks(new Date("2020-01-01T00:00:00.000Z"), new Date("2024-01-01T00:00:00.000Z"));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunksReach(chunks, new Date("2024-01-01T00:00:00.000Z"))).toBe(true);
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      if (!chunk) continue;
      expect(chunk.to.getTime() - chunk.from.getTime()).toBeLessThanOrEqual(364 * 24 * 60 * 60 * 1000);
      const next = chunks[i + 1];
      if (next) expect(next.from.getTime()).toBeGreaterThan(chunk.to.getTime());
    }
    expect(yearChunks(new Date("2026-12-13T00:00:00.000Z"), new Date("2026-12-12T00:00:00.000Z"))).toEqual([]);
  });
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}
