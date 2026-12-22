import { withBasePath } from "@/basePath";
import { readConfig } from "@/config";
import { earlyGitHubCallbackRedirect, handleGitHubCallback } from "@/server/handlers";
import { loadDeps } from "@/server/deps";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const now = new Date();
    const early = earlyGitHubCallbackRedirect(request, readConfig(), now);
    if (early) return early;
    return await handleGitHubCallback(request, loadDeps(now));
  } catch {
    return new Response(null, {
      status: 302,
      headers: { location: withBasePath("/join?error=oauth_failed"), "cache-control": "no-store" },
    });
  }
}
