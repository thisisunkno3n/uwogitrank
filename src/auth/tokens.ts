import { createHmac, randomBytes, randomInt, createHash } from "node:crypto";
import { hashesMatch } from "@/domain/codes";

export const SESSION_COOKIE = "uwogitrank_session";
export const STATE_COOKIE = "uwogitrank_oauth_state";
export const PENDING_EMAIL_COOKIE = "uwogitrank_pending_email";
const SESSION_SECONDS = 14 * 24 * 60 * 60;
const STATE_SECONDS = 10 * 60;
const PENDING_EMAIL_SECONDS = 15 * 60;

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

function pack(secret: string, payload: unknown): string {
  const body = encodeJson(payload);
  return `${body}.${sign(secret, body)}`;
}

function unpack(
  token: string,
  secret: string,
  nowSeconds: number,
): { uid?: string; exp?: number; n?: string; next?: string; email?: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  if (!body || !signature || !hashesMatch(signature, sign(secret, body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
      n?: unknown;
      next?: unknown;
      email?: unknown;
    };
    if (typeof payload.exp !== "number" || payload.exp < nowSeconds) return null;
    return {
      uid: typeof payload.uid === "string" ? payload.uid : undefined,
      exp: payload.exp,
      n: typeof payload.n === "string" ? payload.n : undefined,
      next: typeof payload.next === "string" ? payload.next : undefined,
      email: typeof payload.email === "string" ? payload.email : undefined,
    };
  } catch {
    return null;
  }
}

export function issueSession(userId: string, secret: string, nowMs: number): string {
  return pack(secret, { uid: userId, exp: Math.floor(nowMs / 1000) + SESSION_SECONDS });
}

export function readSession(token: string, secret: string, nowMs: number): { uid: string } | null {
  const payload = unpack(token, secret, Math.floor(nowMs / 1000));
  if (!payload?.uid) return null;
  return { uid: payload.uid };
}

export function issueState(secret: string, nowMs: number, next?: string | null): string {
  return pack(secret, {
    n: randomBytes(16).toString("base64url"),
    exp: Math.floor(nowMs / 1000) + STATE_SECONDS,
    ...(next ? { next } : {}),
  });
}

export function readState(token: string, secret: string, nowMs: number): boolean {
  return Boolean(readStatePayload(token, secret, nowMs)?.n);
}

export function readStatePayload(
  token: string,
  secret: string,
  nowMs: number,
): { n: string; next: string | null } | null {
  const payload = unpack(token, secret, Math.floor(nowMs / 1000));
  if (!payload?.n) return null;
  return { n: payload.n, next: payload.next ?? null };
}

export function issuePendingEmail(email: string, secret: string, nowMs: number): string {
  return pack(secret, {
    email,
    exp: Math.floor(nowMs / 1000) + PENDING_EMAIL_SECONDS,
  });
}

export function readPendingEmail(token: string, secret: string, nowMs: number): string | null {
  const payload = unpack(token, secret, Math.floor(nowMs / 1000));
  return payload?.email ?? null;
}

export function hashVerificationCode(pepper: string, userId: string, email: string, code: string): string {
  return createHash("sha256").update(`${pepper}:${userId}:${email}:${code}`).digest("hex");
}

export function generateNumericCode(random: (max: number) => number = (max) => randomInt(max)): string {
  return random(1_000_000).toString().padStart(6, "0");
}
