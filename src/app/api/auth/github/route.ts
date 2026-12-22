import { readConfig } from "@/config";
import { handleGitHubStart } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  try {
    return handleGitHubStart(readConfig(), new Date());
  } catch (error) {
    return respond(error);
  }
}
