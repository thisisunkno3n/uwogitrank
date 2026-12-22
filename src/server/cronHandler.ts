import { hashesMatch } from "@/domain/codes";
import { json } from "@/domain/http";
import { utcDate } from "@/domain/dates";
import type { AppConfig } from "@/config";
import type { Store } from "@/db/types";
import type { GitHubPublicClient } from "@/github/client";
import { refreshDueUsers } from "@/jobs/refresh";
import { respond } from "@/server/respond";

export const CRON_MAX_CHAIN = 30;
const LOCK_NAME = "github_refresh";
const LOCK_MS = 6 * 60 * 1000;

export function continuationUrl(appUrl: string, chain: number): string | null {
  let url: URL;
  try {
    url = new URL(`${appUrl.replace(/\/+$/, "")}/api/cron/github-refresh`);
  } catch {
    return null;
  }
  const localhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localhost)) return null;
  url.searchParams.set("chain", String(chain));
  return url.toString();
}

export async function handleCron(
  request: Request,
  deps: {
    config: AppConfig;
    openStore: () => Store;
    openGitHub: () => GitHubPublicClient;
    now: () => Date;
    timeBudgetMs: number;
    limit: number;
    continueJob: (url: string) => Promise<void>;
    onUpdated?: () => void;
  },
): Promise<Response> {
  if (!deps.config.cronSecret) {
    return json(503, { error: "cron_unconfigured", message: "Set CRON_SECRET." });
  }
  const header = request.headers.get("authorization") ?? "";
  if (!hashesMatch(header, `Bearer ${deps.config.cronSecret}`)) {
    return json(401, { error: "unauthorized", message: "Missing or wrong cron secret." });
  }
  if (!deps.config.githubToken) {
    return json(503, { error: "github_unconfigured", message: "Set GITHUB_TOKEN for the nightly public-data job." });
  }
  const url = new URL(request.url);
  const chainRaw = url.searchParams.get("chain") ?? "0";
  if (!/^\d+$/.test(chainRaw)) return json(400, { error: "bad_chain", message: "Chain must be a number." });
  const chain = Number(chainRaw);
  if (chain > CRON_MAX_CHAIN) return json(400, { error: "bad_chain", message: "Chain limit reached." });

  let store: Store;
  try {
    store = deps.openStore();
  } catch (error) {
    return respond(error);
  }

  const now = deps.now();
  const locked = await store.acquireJobLock(LOCK_NAME, new Date(now.getTime() + LOCK_MS), now);
  if (!locked) {
    return json(200, { ok: true, skipped: "already_running", date: utcDate(now) });
  }

  try {
    const result = await refreshDueUsers({
      store,
      github: deps.openGitHub(),
      now,
      limit: deps.limit,
      timeBudgetMs: deps.timeBudgetMs,
    });
    if (result.updated.length > 0) deps.onUpdated?.();
    let continued = false;
    let continuationError: string | null = null;
    if (result.remaining > 0 && chain < CRON_MAX_CHAIN) {
      const next = continuationUrl(deps.config.appUrl, chain + 1);
      if (next) {
        try {
          await deps.continueJob(next);
          continued = true;
        } catch {
          continuationError = "could_not_continue";
        }
      }
    }
    return json(200, {
      ok: true,
      date: utcDate(now),
      updated: result.updated,
      failed: result.failed,
      remaining: result.remaining,
      continued,
      continuationError,
      chain,
    });
  } catch (error) {
    return respond(error);
  } finally {
    await store.releaseJobLock(LOCK_NAME, deps.now());
  }
}
