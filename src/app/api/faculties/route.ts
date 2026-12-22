import { handleFaculties } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-static";
export const runtime = "nodejs";

export function GET() {
  try {
    return handleFaculties();
  } catch (error) {
    return respond(error);
  }
}
