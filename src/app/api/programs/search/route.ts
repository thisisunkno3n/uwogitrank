import { handleProgramSearch } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  try {
    return handleProgramSearch(request);
  } catch (error) {
    return respond(error);
  }
}
