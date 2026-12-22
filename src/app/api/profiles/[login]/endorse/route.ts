import { handleEndorse } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ login: string }> }) {
  try {
    const { login } = await context.params;
    return await handleEndorse(login, request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
