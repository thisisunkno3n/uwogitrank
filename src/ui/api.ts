import { withBasePath } from "@/basePath";
import { leaderboardPath } from "@/ui/query";
import type {
  EndorseResult,
  FacultyCatalog,
  LeaderboardResponse,
  MyAccount,
  ProfilePatchBody,
  ProgramSearchResponse,
  PublicProfile,
  VerifyRequestResult,
} from "@/ui/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const REQUEST_TIMEOUT_MS = 12_000;

export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("accept", "application/json");
  if (typeof init?.body === "string" && !headers.has("content-type")) headers.set("content-type", "application/json");
  let response: Response;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    response = await fetch(withBasePath(path), {
      ...init,
      headers,
      cache: "no-store",
      signal,
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === "TimeoutError") {
      throw new ApiError(0, "timeout", "The server took too long to respond. Try again.");
    }
    throw new ApiError(0, "network", "The server could not be reached.");
  }
  const body = await parseBody(response);
  if (!response.ok) {
    const message = isRecord(body) && typeof body.message === "string" ? body.message : "Something went wrong.";
    const code = isRecord(body) && typeof body.error === "string" ? body.error : "request_failed";
    throw new ApiError(response.status, code, message);
  }
  return body as T;
}

export function getLeaderboard(period: string | null, faculty: string | null, program: string | null) {
  return requestJson<LeaderboardResponse>(leaderboardPath(period, faculty, program));
}

export function getFaculties() {
  return requestJson<FacultyCatalog>("/api/faculties");
}

export function getProfile(login: string) {
  return requestJson<PublicProfile>(`/api/profiles/${encodeURIComponent(login)}`);
}

export function toggleEndorse(login: string) {
  return requestJson<EndorseResult>(`/api/profiles/${encodeURIComponent(login)}/endorse`, { method: "POST" });
}

export function getMe() {
  return requestJson<MyAccount>("/api/me");
}

export function updateMe(patch: ProfilePatchBody) {
  return requestJson<MyAccount>("/api/me", { method: "PATCH", body: JSON.stringify(patch) });
}

export function completeOnboarding() {
  return requestJson<MyAccount>("/api/me/onboarding/complete", { method: "POST" });
}

export function uploadAvatar(file: Blob) {
  const form = new FormData();
  form.set("file", file, "avatar");
  return requestJson<MyAccount>("/api/me/avatar", { method: "POST", body: form });
}

export function resetAvatar() {
  return requestJson<MyAccount>("/api/me/avatar", { method: "DELETE" });
}

export function searchPrograms(query: string, signal?: AbortSignal) {
  return requestJson<ProgramSearchResponse>(`/api/programs/search?q=${encodeURIComponent(query)}`, { signal });
}

export function startOnboarding(email: string) {
  return requestJson<{ ok: true; email: string }>("/api/onboarding/email", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function requestCode(email: string) {
  return requestJson<VerifyRequestResult>("/api/auth/verify/request", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function confirmCode(email: string, code: string) {
  return requestJson<{ ok: true; verified: true }>("/api/auth/verify/confirm", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

export function logOut() {
  return requestJson<{ ok: true }>("/api/auth/logout", { method: "POST" });
}
