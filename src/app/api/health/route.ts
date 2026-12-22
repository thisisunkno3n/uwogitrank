import { handleHealth } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  try {
    return handleHealth();
  } catch (error) {
    return respond(error);
  }
}
