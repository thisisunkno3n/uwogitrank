/**
 * The app is served under this prefix on every host (felixjeong.com rewrites it to the Vercel
 * project, which also serves it here). `next.config.ts` reads it for `basePath`.
 *
 * Next.js adds the prefix to `<Link>`, `useRouter`, and `redirect()` on its own. Plain `<a>`,
 * `<img>`, `fetch`, `window.location`, and Location headers in route handlers do not get it,
 * so those go through `withBasePath`.
 */
export const BASE_PATH = "/lab/uwogitrank";

function hasBasePath(path: string): boolean {
  if (!path.startsWith(BASE_PATH)) return false;
  const next = path.charAt(BASE_PATH.length);
  return next === "" || next === "/" || next === "?" || next === "#";
}

/** Prefix an app-relative path such as `/api/me` or `/?period=7d`. Already-prefixed paths are returned unchanged. */
export function withBasePath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || hasBasePath(path)) return path;
  if (path === "/") return BASE_PATH;
  if (path.startsWith("/?") || path.startsWith("/#")) return `${BASE_PATH}${path.slice(1)}`;
  return `${BASE_PATH}${path}`;
}

/**
 * Normalize an absolute app URL (`APP_URL`, `PUBLIC_APP_URL`). A bare origin gets the base path;
 * a URL that already has a path is kept as written. The result never ends with a slash.
 */
export function appBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed;
  }
  if (url.pathname === "/" || url.pathname === "") return `${url.origin}${BASE_PATH}`;
  return trimmed;
}
