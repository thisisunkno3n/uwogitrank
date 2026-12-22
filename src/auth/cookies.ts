import type { AppConfig } from "@/config";
import { PENDING_EMAIL_COOKIE, SESSION_COOKIE, STATE_COOKIE } from "@/auth/tokens";

interface CookieOptions {
  maxAge: number;
  httpOnly: boolean;
  secure: boolean;
  path: string;
}

export function secureCookie(config: AppConfig): boolean {
  return config.production || config.appUrl.startsWith("https://");
}

export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Max-Age=${options.maxAge}`,
    `Path=${options.path}`,
    "SameSite=Lax",
  ];
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookie(config: AppConfig, token: string): string {
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: 14 * 24 * 60 * 60,
    httpOnly: true,
    secure: secureCookie(config),
    path: config.cookiePath,
  });
}

export function stateCookie(config: AppConfig, token: string): string {
  return serializeCookie(STATE_COOKIE, token, {
    maxAge: 10 * 60,
    httpOnly: true,
    secure: secureCookie(config),
    path: config.cookiePath,
  });
}

export function pendingEmailCookie(config: AppConfig, token: string): string {
  return serializeCookie(PENDING_EMAIL_COOKIE, token, {
    maxAge: 15 * 60,
    httpOnly: true,
    secure: secureCookie(config),
    path: config.cookiePath,
  });
}

export function clearCookie(config: AppConfig, name: string): string {
  return serializeCookie(name, "", {
    maxAge: 0,
    httpOnly: true,
    secure: secureCookie(config),
    path: config.cookiePath,
  });
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  const prefix = `${name}=`;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}
