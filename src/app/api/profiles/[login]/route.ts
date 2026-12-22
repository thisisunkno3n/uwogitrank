import { handleProfile } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ login: string }> }) {
  try {
    const { login } = await context.params;
    return await handleProfile(login, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
