import { readConfig } from "@/config";
import { handleLogout } from "@/server/handlers";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function POST() {
  try {
    return handleLogout(readConfig());
  } catch (error) {
    return respond(error);
  }
}
