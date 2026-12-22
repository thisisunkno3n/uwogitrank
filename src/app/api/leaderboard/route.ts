import { handleLeaderboard } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    return await handleLeaderboard(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
