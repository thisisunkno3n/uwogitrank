import { handleOnboardingComplete } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    return await handleOnboardingComplete(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
