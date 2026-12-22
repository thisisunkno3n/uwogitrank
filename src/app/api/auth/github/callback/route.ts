import { withBasePath } from "@/basePath";
import { handleGitHubCallback } from "@/server/handlers";
import { loadDeps } from "@/server/deps";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    return await handleGitHubCallback(request, loadDeps());
  } catch {
    return new Response(null, {
      status: 302,
      headers: { location: withBasePath("/join?error=oauth_failed"), "cache-control": "no-store" },
    });
  }
}
