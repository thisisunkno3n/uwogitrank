import { readConfig } from "@/config";
import { createGitHubClient } from "@/github/client";
import { createStore } from "@/db/createStore";
import { handleCron } from "@/server/cronHandler";
import { nextPublicCache } from "@/server/publicCache";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const config = readConfig();
  try {
    return await handleCron(request, {
      config,
      openStore: () => createStore(config),
      openGitHub: () => createGitHubClient({ token: config.githubToken ?? "", pauseMs: 2100 }),
      now: () => new Date(),
      timeBudgetMs: 240_000,
      limit: 100,
      onUpdated: nextPublicCache.purge,
      continueJob: async (url) => {
        const response = await fetch(url, {
          headers: { authorization: `Bearer ${config.cronSecret ?? ""}` },
          cache: "no-store",
        });
        await response.body?.cancel();
      },
    });
  } catch (error) {
    return respond(error);
  }
}
