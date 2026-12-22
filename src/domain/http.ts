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

/**
 * A response that is the same for every visitor.
 *
 * The CDN lifetime goes in `Vercel-CDN-Cache-Control`, which only this project's CDN sees. felixjeong.com
 * proxies here from another Vercel project, and a purge cannot reach a copy held there, so
 * `Cache-Control` tells everything downstream to revalidate.
 */
export function publicJson(
  body: unknown,
  cache: { cdnSeconds: number; staleSeconds: number; browserSeconds?: number; tag?: string },
): Response {
  const headers = new Headers({
    "cache-control": cache.browserSeconds ? `public, max-age=${cache.browserSeconds}` : "public, max-age=0, must-revalidate",
    "vercel-cdn-cache-control": `public, s-maxage=${cache.cdnSeconds}, stale-while-revalidate=${cache.staleSeconds}`,
  });
  if (cache.tag) headers.set("vercel-cache-tag", cache.tag);
  return Response.json(body, { status: 200, headers });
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
