import { HttpError } from "@/domain/http";

export const DB_QUERY_TIMEOUT_MS = 8_000;

export class DatabaseTimeoutError extends HttpError {
  constructor() {
    super(503, "The database took too long to respond. Try again in a moment.", "database_timeout");
    this.name = "DatabaseTimeoutError";
  }
}

export function isDatabaseFailure(error: unknown): boolean {
  if (error instanceof DatabaseTimeoutError) return true;
  if (error instanceof HttpError && (error.code === "database_timeout" || error.code === "database_unavailable")) {
    return true;
  }
  const code =
    typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  if (
    code === "CONNECT_TIMEOUT" ||
    code === "CONNECTION_CLOSED" ||
    code === "CONNECTION_ENDED" ||
    code === "CONNECTION_DESTROYED" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code.startsWith("08")
  ) {
    return true;
  }
  const message = error instanceof Error ? error.message : "";
  return /connect(?:ion)?(?:_| )?(?:timeout|closed|ended|destroyed)|ECONNRESET|ETIMEDOUT/i.test(message);
}

export async function withTimeout<T>(work: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      onTimeout?.();
      reject(new DatabaseTimeoutError());
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    if (timedOut) void work.catch(() => undefined);
  }
}
