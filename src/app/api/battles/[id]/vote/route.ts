import { handleVote } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return await handleVote(id, request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
