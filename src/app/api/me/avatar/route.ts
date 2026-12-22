import { handleAvatarDelete, handleAvatarUpload } from "@/server/handlers";
import { loadDeps } from "@/server/deps";
import { respond } from "@/server/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    return await handleAvatarUpload(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}

export async function DELETE(request: Request) {
  try {
    return await handleAvatarDelete(request, loadDeps());
  } catch (error) {
    return respond(error);
  }
}
