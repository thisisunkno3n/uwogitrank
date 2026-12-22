import { readConfig } from "@/config";
import { handleGitHubStart } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  try {
    return handleGitHubStart(readConfig(), new Date(), request);
  } catch (error) {
    return respond(error);
  }
}
