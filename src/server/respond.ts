import { resetSql } from "@/db/createStore";
import { StoreError } from "@/db/errors";
import { isDatabaseFailure } from "@/db/timeout";
import { json, toErrorResponse } from "@/domain/http";
import { mapStoreError } from "@/server/actions";

export function respond(error: unknown): Response {
  if (error instanceof StoreError) return toErrorResponse(mapStoreError(error));
  if (isDatabaseFailure(error)) {
    resetSql();
    return json(503, {
      error: "database_unavailable",
      message: "The database is temporarily unavailable. Try again in a moment.",
    });
  }
  return toErrorResponse(error);
}
