import { mapStoreError } from "@/server/actions";
import { StoreError } from "@/db/errors";
import { toErrorResponse } from "@/domain/http";

export function respond(error: unknown): Response {
  if (error instanceof StoreError) return toErrorResponse(mapStoreError(error));
  return toErrorResponse(error);
}
