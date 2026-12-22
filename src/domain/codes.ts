import { timingSafeEqual } from "node:crypto";

export const CODE_MAX_ATTEMPTS = 5;
export const CODE_TTL_MS = 15 * 60 * 1000;

export type CodeStatus = "ok" | "missing" | "invalid" | "expired" | "too_many_attempts";

export interface OpenCode {
  email: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
}

export function hashesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function judgeVerificationCode(input: {
  open: OpenCode | null;
  email: string;
  codeHash: string;
  now: Date;
  maxAttempts: number;
}): { status: CodeStatus; attempts: number; consume: boolean } {
  if (!input.open) {
    return { status: "missing", attempts: 0, consume: false };
  }
  if (input.open.attempts >= input.maxAttempts) {
    return { status: "too_many_attempts", attempts: input.open.attempts, consume: false };
  }
  if (Date.parse(input.open.expiresAt) <= input.now.getTime()) {
    return { status: "expired", attempts: input.open.attempts, consume: false };
  }
  const emailMatches = input.open.email === input.email;
  const hashMatches = emailMatches && hashesMatch(input.open.codeHash, input.codeHash);
  if (!hashMatches) {
    return { status: "invalid", attempts: input.open.attempts + 1, consume: false };
  }
  return { status: "ok", attempts: input.open.attempts, consume: true };
}
