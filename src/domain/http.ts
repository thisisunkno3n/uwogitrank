export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function json(status: number, body: unknown, headers?: Headers): Response {
  const next = headers ?? new Headers();
  next.set("cache-control", "no-store");
  return Response.json(body, { status, headers: next });
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return json(error.status, { error: error.code, message: error.message });
  }
  console.error("uwogitrank request failed");
  return json(500, { error: "internal", message: "Something went wrong." });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Expected a JSON body.", "bad_json");
  }
}
