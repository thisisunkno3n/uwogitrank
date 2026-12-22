import { withBasePath } from "@/basePath";
import type { AppConfig } from "@/config";
import { clearCookie, pendingEmailCookie, readCookie, sessionCookie, stateCookie } from "@/auth/cookies";
import { createGitHubOAuthClient, type GitHubOAuthClient } from "@/auth/githubOAuth";
import {
  issuePendingEmail,
  issueSession,
  issueState,
  PENDING_EMAIL_COOKIE,
  readPendingEmail,
  readSession,
  readStatePayload,
  SESSION_COOKIE,
  STATE_COOKIE,
} from "@/auth/tokens";
import { hashesMatch } from "@/domain/codes";
import { utcDate } from "@/domain/dates";
import { HttpError, json, publicJson, readJson } from "@/domain/http";
import { isGitHubLogin } from "@/domain/login";
import { catalogNote, listFaculties } from "@/domain/faculties";
import { isPubliclyListed, safeInternalPath } from "@/domain/profile";
import { searchPrograms } from "@/domain/programSearch";
import { resetSql } from "@/db/createStore";
import { withTimeout } from "@/db/timeout";
import { refreshOneUser } from "@/jobs/refresh";
import type { AppDeps } from "@/server/deps";
import { PUBLIC_TAG } from "@/server/publicCache";
import { AVATAR_MAX_BYTES, detectImage, uploadAvatarObject } from "@/storage/avatars";
import {
  buildLeaderboard,
  castVote,
  completeGitHubLogin,
  completeOnboarding,
  confirmVerificationCode,
  getPublicProfile,
  myAccount,
  openBattle,
  requestPendingEmail,
  requestVerificationCode,
  toggleEndorsementForLogin,
  updateMyProfile,
} from "@/server/actions";

const LEADERBOARD_TIMEOUT_MS = 8_000;
const ONBOARDING_REFRESH_BUDGET_MS = 7_000;
const PUBLIC_CACHE = { cdnSeconds: 30, staleSeconds: 300, tag: PUBLIC_TAG };
/** The catalog ships with the code, and a deployment starts with an empty CDN cache. */
const CATALOG_CACHE = { cdnSeconds: 86_400, staleSeconds: 86_400, browserSeconds: 300 };

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers();
  headers.set("location", location);
  headers.set("cache-control", "no-store");
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function viewerId(request: Request, config: AppConfig, now: Date): string | null {
  if (!config.sessionSecret) return null;
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return readSession(token, config.sessionSecret, now.getTime())?.uid ?? null;
}

/** The session is signed, so this needs no query. Actions reject an id whose user is gone. */
function requireViewer(request: Request, deps: AppDeps): string {
  const id = viewerId(request, deps.config, deps.now);
  if (!id) throw new HttpError(401, "Sign in required.", "unauthenticated");
  return id;
}

export function handleHealth(now = new Date()): Response {
  return json(200, { ok: true, service: "uwogitrank", time: now.toISOString() });
}

export function handleFaculties(): Response {
  return publicJson({ note: catalogNote(), faculties: listFaculties() }, CATALOG_CACHE);
}

export function handleProgramSearch(request: Request): Response {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  return publicJson({ query, matches: searchPrograms(query) }, CATALOG_CACHE);
}

function joinErrorRedirect(code: string, cookies: string[] = []): Response {
  return redirect(withBasePath(`/join?error=${encodeURIComponent(code)}`), cookies);
}

export function handleGitHubStart(config: AppConfig, now: Date, request?: Request): Response {
  if (!config.sessionSecret || !config.githubClientId || !config.githubClientSecret) {
    return joinErrorRedirect("oauth_unconfigured");
  }
  const next = request ? safeInternalPath(new URL(request.url).searchParams.get("next")) : null;
  const state = issueState(config.sessionSecret, now.getTime(), next);
  const oauth = createGitHubOAuthClient(config);
  return redirect(oauth.authorizationUrl(state), [stateCookie(config, state)]);
}

/** Cancel, expiry, and missing-code replies do not need the database. */
export function earlyGitHubCallbackRedirect(request: Request, config: AppConfig, now: Date): Response | null {
  if (!config.sessionSecret || !config.githubClientId || !config.githubClientSecret) {
    return joinErrorRedirect("oauth_unconfigured");
  }
  const url = new URL(request.url);
  const clearState = [clearCookie(config, STATE_COOKIE)];
  if (url.searchParams.get("error")) {
    return joinErrorRedirect("oauth_cancelled", clearState);
  }
  const state = url.searchParams.get("state") ?? "";
  const cookie = readCookie(request, STATE_COOKIE) ?? "";
  const statePayload = readStatePayload(cookie, config.sessionSecret, now.getTime());
  const stateOk = cookie.length > 0 && hashesMatch(cookie, state) && Boolean(statePayload);
  if (!stateOk) {
    return joinErrorRedirect("bad_state", clearState);
  }
  if (!url.searchParams.get("code")) return joinErrorRedirect("missing_code", clearState);
  return null;
}

export async function handleGitHubCallback(
  request: Request,
  deps: AppDeps & { oauth?: GitHubOAuthClient },
): Promise<Response> {
  const early = earlyGitHubCallbackRedirect(request, deps.config, deps.now);
  if (early) return early;
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const cookie = readCookie(request, STATE_COOKIE) ?? "";
  const statePayload = readStatePayload(cookie, deps.config.sessionSecret, deps.now.getTime());
  const nextPath = safeInternalPath(statePayload?.next) ?? "/signed-in";
  const code = url.searchParams.get("code");
  if (!code) return joinErrorRedirect("missing_code", [clearCookie(deps.config, STATE_COOKIE)]);
  const oauth = deps.oauth ?? createGitHubOAuthClient(deps.config);
  const pendingToken = readCookie(request, PENDING_EMAIL_COOKIE);
  const pendingEmail =
    pendingToken && deps.config.sessionSecret
      ? readPendingEmail(pendingToken, deps.config.sessionSecret, deps.now.getTime())
      : null;
  const clearCookies = [clearCookie(deps.config, STATE_COOKIE)];
  if (pendingToken) clearCookies.push(clearCookie(deps.config, PENDING_EMAIL_COOKIE));
  try {
    const accessToken = await oauth.exchangeCode(code);
    const identity = await oauth.fetchIdentity(accessToken);
    try {
      let user = await completeGitHubLogin(deps.store, identity, deps.now);
      if (pendingEmail && !user.verifiedAt) {
        const githubHasPending = identity.emails.some(
          (email) => email.verified && email.email.trim().toLowerCase() === pendingEmail,
        );
        const githubHasUwo = identity.emails.some((email) => email.verified && email.email.trim().toLowerCase().endsWith("@uwo.ca"));
        if (githubHasPending || githubHasUwo) {
          user = (await deps.store.getUserById(user.id)) ?? user;
        } else {
          try {
            await requestVerificationCode({
              store: deps.store,
              userId: user.id,
              rawEmail: pendingEmail,
              now: deps.now,
              codePepper: deps.config.codePepper,
              email: deps.email,
              sink: deps.sink,
              devSinkEnabled: deps.config.devCodeSink,
            });
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
          }
        }
      }
      // Signing in copies the current GitHub name and photo.
      if (isPubliclyListed(user)) deps.publicCache.purge();
      const session = sessionCookie(deps.config, issueSession(user.id, deps.config.sessionSecret, deps.now.getTime()));
      const destination = isPubliclyListed(user) ? nextPath : "/join";
      return redirect(withBasePath(destination), [session, ...clearCookies]);
    } catch (error) {
      if (error instanceof HttpError && error.code === "email_taken") {
        const user = await deps.store.getUserByLogin(identity.login);
        if (user) {
          const session = sessionCookie(deps.config, issueSession(user.id, deps.config.sessionSecret, deps.now.getTime()));
          return joinErrorRedirect("email_taken", [session, ...clearCookies]);
        }
      }
      throw error;
    }
  } catch {
    return joinErrorRedirect("oauth_failed", clearCookies);
  }
}

export function handleLogout(config: AppConfig): Response {
  return json(200, { ok: true }, new Headers({ "set-cookie": clearCookie(config, SESSION_COOKIE) }));
}

export async function handleVerifyRequest(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  const body = (await readJson(request)) as { email?: unknown };
  if (!body || typeof body !== "object" || typeof body.email !== "string") {
    throw new HttpError(400, "Send {\"email\":\"you@uwo.ca\"}.", "bad_json");
  }
  const result = await requestVerificationCode({
    store: deps.store,
    userId,
    rawEmail: body.email,
    now: deps.now,
    codePepper: deps.config.codePepper,
    email: deps.email,
    sink: deps.sink,
    devSinkEnabled: deps.config.devCodeSink,
  });
  return json(200, result);
}

export async function handleVerifyConfirm(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  const body = (await readJson(request)) as { email?: unknown; code?: unknown };
  if (!body || typeof body !== "object" || typeof body.email !== "string" || typeof body.code !== "string") {
    throw new HttpError(400, "Send {\"email\":\"you@uwo.ca\",\"code\":\"123456\"}.", "bad_json");
  }
  return json(
    200,
    await confirmVerificationCode({
      store: deps.store,
      userId,
      rawEmail: body.email,
      code: body.code,
      now: deps.now,
      codePepper: deps.config.codePepper,
    }),
  );
}

export async function handleMe(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  return json(200, await myAccount(deps.store, userId));
}

export async function handleUpdateMe(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  const body = (await readJson(request)) as Record<string, unknown>;
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "Send a JSON profile object.", "bad_json");
  }
  await updateMyProfile(deps.store, userId, body, deps.now);
  deps.publicCache.purge();
  return json(200, await myAccount(deps.store, userId));
}

export async function handleOnboardingEmail(request: Request, deps: AppDeps): Promise<Response> {
  if (!deps.config.sessionSecret) {
    throw new HttpError(503, "SESSION_SECRET is not set.", "oauth_unconfigured");
  }
  const body = (await readJson(request)) as { email?: unknown };
  if (!body || typeof body !== "object" || typeof body.email !== "string") {
    throw new HttpError(400, "Send {\"email\":\"you@uwo.ca\"}.", "bad_json");
  }
  const email = await requestPendingEmail(deps.store, body.email);
  const token = issuePendingEmail(email, deps.config.sessionSecret, deps.now.getTime());
  return json(200, { ok: true, email }, new Headers({ "set-cookie": pendingEmailCookie(deps.config, token) }));
}

export async function handleOnboardingComplete(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  const updated = await completeOnboarding(deps.store, userId, deps.now);
  if (deps.github) {
    const stats = await deps.store.getGithubStats(updated.id);
    if (!stats?.hasSuccessfulFetch) {
      try {
        await withTimeout(
          refreshOneUser({ store: deps.store, github: deps.github, user: updated, now: deps.now }),
          ONBOARDING_REFRESH_BUDGET_MS,
        );
      } catch {
        /* The student is on the board either way. The nightly job fills GitHub totals. */
      }
    }
  }
  deps.publicCache.purge();
  return json(200, await myAccount(deps.store, userId));
}

export async function handleAvatarUpload(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  if (!(await deps.store.getUserById(userId))) throw new HttpError(401, "Sign in required.", "unauthenticated");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file") ?? form?.get("avatar");
  if (!file || typeof file === "string") {
    throw new HttpError(400, "Send a PNG, JPEG, or WebP file in the file field.", "bad_avatar");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > AVATAR_MAX_BYTES) {
    throw new HttpError(400, "Avatar must be a PNG, JPEG, or WebP image up to 1 MB.", "bad_avatar");
  }
  const image = detectImage(bytes);
  if (!image) throw new HttpError(400, "Avatar must be a PNG, JPEG, or WebP image.", "bad_avatar");
  const customAvatarUrl = await uploadAvatarObject({
    config: deps.config,
    userId,
    bytes,
    image,
  });
  await deps.store.updateProfile(userId, { customAvatarUrl }, deps.now);
  deps.publicCache.purge();
  return json(200, await myAccount(deps.store, userId));
}

export async function handleAvatarDelete(request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  await deps.store.updateProfile(userId, { customAvatarUrl: null }, deps.now);
  deps.publicCache.purge();
  return json(200, await myAccount(deps.store, userId));
}

/** The same for every visitor. `/api/me` lists who the viewer endorsed. */
export async function handleLeaderboard(request: Request, deps: AppDeps): Promise<Response> {
  const url = new URL(request.url);
  const board = await withTimeout(
    buildLeaderboard({
      store: deps.store,
      periodRaw: url.searchParams.get("period"),
      facultyRaw: url.searchParams.get("faculty"),
      programRaw: url.searchParams.get("program"),
      publicAppUrl: deps.config.publicAppUrl,
      now: deps.now,
      loadBoard: (period, read) => deps.publicCache.board([period, utcDate(deps.now), deps.config.publicAppUrl], read),
    }),
    LEADERBOARD_TIMEOUT_MS,
    resetSql,
  );
  return publicJson(board, PUBLIC_CACHE);
}

export async function handleProfile(login: string, deps: AppDeps): Promise<Response> {
  if (!isGitHubLogin(login)) throw new HttpError(400, "That GitHub login is not valid.", "bad_login");
  const profile = await getPublicProfile({
    store: deps.store,
    login,
    viewerId: null,
    publicAppUrl: deps.config.publicAppUrl,
    now: deps.now,
  });
  return publicJson(profile, PUBLIC_CACHE);
}

export async function handleEndorse(login: string, request: Request, deps: AppDeps): Promise<Response> {
  if (!isGitHubLogin(login)) throw new HttpError(400, "That GitHub login is not valid.", "bad_login");
  const userId = requireViewer(request, deps);
  const result = await toggleEndorsementForLogin(deps.store, userId, login, deps.now, deps.config.publicAppUrl);
  deps.publicCache.purge();
  return json(200, result);
}

export async function handleOpenBattle(request: Request, deps: AppDeps, rng: () => number = Math.random): Promise<Response> {
  const userId = requireViewer(request, deps);
  const battle = await openBattle(deps.store, userId, rng, deps.now, deps.config.publicAppUrl);
  return json(200, battle);
}

export async function handleGetBattle(id: string, deps: AppDeps): Promise<Response> {
  const battle = await deps.store.getBattle(id);
  if (!battle) throw new HttpError(404, "Battle not found.", "not_found");
  const [left, right] = await Promise.all([
    deps.store.getUserById(battle.leftUserId),
    deps.store.getUserById(battle.rightUserId),
  ]);
  if (!isPubliclyListed(left) || !isPubliclyListed(right)) throw new HttpError(404, "Battle not found.", "not_found");
  return json(200, {
    battleId: battle.id,
    left: { login: left.login, elo: left.elo },
    right: { login: right.login, elo: right.elo },
  });
}

export async function handleVote(id: string, request: Request, deps: AppDeps): Promise<Response> {
  const userId = requireViewer(request, deps);
  const body = (await readJson(request)) as { winnerId?: unknown; winnerLogin?: unknown };
  const winnerId = typeof body?.winnerId === "string" ? body.winnerId : undefined;
  const winnerLogin = typeof body?.winnerLogin === "string" ? body.winnerLogin : undefined;
  const result = await castVote({
    store: deps.store,
    voterId: userId,
    battleId: id,
    winnerId,
    winnerLogin,
    now: deps.now,
    publicAppUrl: deps.config.publicAppUrl,
  });
  deps.publicCache.purge();
  return json(200, result);
}

export async function handleDevVerificationCode(request: Request, deps: AppDeps): Promise<Response> {
  if (!deps.config.devCodeSink) return new Response("Not found", { status: 404 });
  const email = new URL(request.url).searchParams.get("email");
  if (!email) return json(400, { error: "email_required", message: "Pass ?email=you@uwo.ca" });
  const record = await deps.sink.read(email);
  if (!record) return json(404, { error: "not_found", message: "No code is waiting for that email." });
  return json(200, { email: record.email, code: record.code, expiresAt: record.expiresAt });
}
