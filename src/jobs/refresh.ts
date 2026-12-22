import { utcDate } from "@/domain/dates";
import { rankScore } from "@/domain/score";
import type { Store } from "@/db/types";
import type { GitHubPublicClient } from "@/github/client";

export interface RefreshReport {
  updated: string[];
  failed: { login: string; message: string }[];
  remaining: number;
}

export function redactSecrets(message: string): string {
  return message
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/ghp_[A-Za-z0-9]+/g, "[redacted]")
    .replace(/github_pat_[A-Za-z0-9_]+/g, "[redacted]");
}

function safeMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "GitHub fetch failed";
  return redactSecrets(message).replace(/\s+/g, " ").slice(0, 240);
}

export async function refreshOneUser(input: {
  store: Store;
  github: GitHubPublicClient;
  user: { id: string; login: string; elo: number };
  now: Date;
}): Promise<void> {
  const today = utcDate(input.now);
  const stats = await input.github.fetchPublicStats(input.user.login);
  const fresh = await input.store.getUserById(input.user.id);
  const endorsements = (await input.store.endorsementCounts([input.user.id])).get(input.user.id) ?? 0;
  const elo = fresh?.elo ?? input.user.elo;
  const parts = {
    stars: stats.stars,
    mergedPrs: stats.mergedPrs,
    commits: stats.commits,
    endorsements,
    elo,
  };
  const fetchedAt = input.now.toISOString();
  await input.store.recordRefresh(
    {
      userId: input.user.id,
      stars: stats.stars,
      mergedPrs: stats.mergedPrs,
      commits: stats.commits,
      starsCapped: stats.starsCapped,
      mergedPrsCapped: stats.mergedPrsCapped,
      commitsCapped: stats.commitsCapped,
      hasSuccessfulFetch: true,
      fetchedAt,
      fetchError: null,
    },
    {
      userId: input.user.id,
      capturedOn: today,
      stars: stats.stars,
      mergedPrs: stats.mergedPrs,
      commits: stats.commits,
      endorsements,
      elo,
      rankScore: rankScore(parts),
    },
  );
}

export async function refreshDueUsers(input: {
  store: Store;
  github: GitHubPublicClient;
  now: Date;
  limit: number;
  timeBudgetMs: number;
}): Promise<RefreshReport> {
  const started = Date.now();
  const today = utcDate(input.now);
  const due = await input.store.listUsersDueForRefresh(today, input.limit);
  const updated: string[] = [];
  const failed: { login: string; message: string }[] = [];

  for (const user of due) {
    if (Date.now() - started >= input.timeBudgetMs) break;
    try {
      await refreshOneUser({ store: input.store, github: input.github, user, now: input.now });
      updated.push(user.login);
    } catch (error) {
      const message = safeMessage(error);
      await input.store.markRefreshFailed(user.id, input.now.toISOString(), message);
      failed.push({ login: user.login, message });
    }
  }

  const remaining = await input.store.countUsersDueForRefresh(today);
  return { updated, failed, remaining };
}
