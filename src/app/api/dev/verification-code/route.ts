import { readConfig } from "@/config";
import { handleDevVerificationCode } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!readConfig().devCodeSink) return new Response("Not found", { status: 404 });
  try {
    return await handleDevVerificationCode(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
