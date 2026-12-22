import type { DisplayPreference, UserRecord } from "@/db/types";
import { HttpError } from "@/domain/http";

const FULL_NAME_MAX = 80;
const ALIAS_MAX = 32;
const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const LINKEDIN_HANDLE = /^[A-Za-z0-9-]{3,100}$/;

export type OnboardingStep = "email" | "github" | "verify" | "profile" | "done";

export interface OnboardingState {
  githubConnected: boolean;
  emailVerified: boolean;
  profileComplete: boolean;
  completed: boolean;
  nextStep: OnboardingStep;
}

export function effectiveDisplayName(user: Pick<UserRecord, "displayPreference" | "alias" | "fullName" | "displayName" | "login">): string {
  if (user.displayPreference === "alias" && user.alias?.trim()) return user.alias.trim();
  if (user.fullName?.trim()) return user.fullName.trim();
  if (user.displayName?.trim()) return user.displayName.trim();
  return user.login;
}

export function effectiveAvatarUrl(user: Pick<UserRecord, "customAvatarUrl" | "avatarUrl">): string | null {
  return user.customAvatarUrl || user.avatarUrl || null;
}

export type PublicUser = UserRecord & {
  verifiedAt: string;
  onboardingCompletedAt: string;
  facultySlug: string;
  programSlug: string;
};

export function isPubliclyListed(user: UserRecord | null | undefined): user is PublicUser {
  return Boolean(user?.verifiedAt && user.onboardingCompletedAt && user.facultySlug && user.programSlug);
}

export function onboardingState(user: UserRecord | null): OnboardingState {
  const githubConnected = Boolean(user);
  const emailVerified = Boolean(user?.verifiedAt);
  const profileComplete = Boolean(user?.facultySlug && user?.programSlug);
  const completed = isPubliclyListed(user);
  let nextStep: OnboardingStep = "done";
  if (!githubConnected) nextStep = "github";
  else if (!emailVerified) nextStep = "verify";
  else if (!profileComplete || !completed) nextStep = "profile";
  return { githubConnected, emailVerified, profileComplete, completed, nextStep };
}

export function normalizeFullName(input: string): string | null {
  const value = input.trim().replace(/\s+/g, " ");
  if (!value) return null;
  if (value.length > FULL_NAME_MAX) {
    throw new HttpError(400, "Full name must be 80 characters or fewer.", "bad_full_name");
  }
  return value;
}

export function normalizeAlias(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (value.length > ALIAS_MAX) {
    throw new HttpError(400, "Alias must be 32 characters or fewer.", "bad_alias");
  }
  return value;
}

export function parseDisplayPreference(input: string): DisplayPreference {
  const value = input.trim().toLowerCase();
  if (value === "name" || value === "alias") return value;
  throw new HttpError(400, "displayPreference must be name or alias.", "bad_display_preference");
}

function rejectDangerousUrl(raw: string): void {
  const lowered = raw.trim().toLowerCase();
  if (lowered.startsWith("javascript:") || lowered.startsWith("data:")) {
    throw new HttpError(400, "That URL is not allowed.", "bad_url");
  }
}

function parseHttpUrl(raw: string, allowHttp: boolean): URL {
  rejectDangerousUrl(raw);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "Enter a valid URL.", "bad_url");
  }
  if (url.protocol === "https:") return url;
  if (allowHttp && url.protocol === "http:") return url;
  throw new HttpError(400, allowHttp ? "Use an http or https URL." : "Use an https URL.", "bad_url");
}

export function normalizeXUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  rejectDangerousUrl(value);
  if (/^https?:\/\//i.test(value)) {
    const url = parseHttpUrl(value, false);
    const host = url.hostname.replace(/^www\./, "");
    if (host !== "x.com" && host !== "twitter.com") {
      throw new HttpError(400, "X links must be on x.com.", "bad_x_url");
    }
    const handle = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!X_HANDLE.test(handle)) throw new HttpError(400, "That X handle is not valid.", "bad_x_url");
    return `https://x.com/${handle}`;
  }
  const handle = value.replace(/^@/, "");
  if (!X_HANDLE.test(handle)) throw new HttpError(400, "That X handle is not valid.", "bad_x_url");
  return `https://x.com/${handle}`;
}

export function normalizeLinkedinUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  rejectDangerousUrl(value);
  if (/^https?:\/\//i.test(value)) {
    const url = parseHttpUrl(value, false);
    const host = url.hostname.replace(/^www\./, "");
    if (host !== "linkedin.com") {
      throw new HttpError(400, "LinkedIn links must be on linkedin.com.", "bad_linkedin_url");
    }
    const parts = url.pathname.split("/").filter(Boolean);
    const handle = parts[0] === "in" ? parts[1] ?? "" : parts[0] ?? "";
    if (!LINKEDIN_HANDLE.test(handle)) throw new HttpError(400, "That LinkedIn handle is not valid.", "bad_linkedin_url");
    return `https://www.linkedin.com/in/${handle}`;
  }
  const handle = value.replace(/^@/, "").replace(/^in\//, "");
  if (!LINKEDIN_HANDLE.test(handle)) throw new HttpError(400, "That LinkedIn handle is not valid.", "bad_linkedin_url");
  return `https://www.linkedin.com/in/${handle}`;
}

export function normalizeWebsiteUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const url = parseHttpUrl(value, true);
  return url.toString();
}

export function normalizeAvatarUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const url = parseHttpUrl(value, false);
  return url.toString();
}

export function safeInternalPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let path = raw.trim();
  if (!path) return null;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  if (path.includes("\\") || path.includes("://") || path.includes("\n") || path.includes("\r")) return null;
  if (/[\0\s]/.test(path)) return null;
  if (path.includes("@")) return null;
  return path;
}
