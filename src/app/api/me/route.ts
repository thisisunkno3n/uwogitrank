import { handleMe, handleUpdateMe } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    return await handleMe(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}

export async function PATCH(request: Request) {
  try {
    return await handleUpdateMe(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
