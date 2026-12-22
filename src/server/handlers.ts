import { withBasePath } from "@/basePath";
import type { AppConfig } from "@/config";
import { clearCookie, readCookie, sessionCookie, stateCookie } from "@/auth/cookies";
import { createGitHubOAuthClient, type GitHubOAuthClient } from "@/auth/githubOAuth";
import { issueSession, issueState, readSession, readState, SESSION_COOKIE, STATE_COOKIE } from "@/auth/tokens";
import { hashesMatch } from "@/domain/codes";
import { HttpError, json, readJson } from "@/domain/http";
import { isGitHubLogin } from "@/domain/login";
import { listFaculties } from "@/domain/faculties";
import type { Store } from "@/db/types";
import type { AppDeps } from "@/server/deps";
import {
  buildLeaderboard,
  castVote,
  completeGitHubLogin,
  confirmVerificationCode,
  getPublicProfile,
  myAccount,
  openBattle,
  requestVerificationCode,
  toggleEndorsementForLogin,
  updateProfile,
} from "@/server/actions";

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

async function requireUser(request: Request, deps: AppDeps) {
  const id = viewerId(request, deps.config, deps.now);
  if (!id) throw new HttpError(401, "Sign in required.", "unauthenticated");
  const user = await deps.store.getUserById(id);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  return user;
}

export function handleHealth(now = new Date()): Response {
  return json(200, { ok: true, service: "uwogitrank", time: now.toISOString() });
}

export function handleFaculties(): Response {
  return json(200, {
    note: "Starter list, not Western's full program catalog. Computer Science is under Science.",
    faculties: listFaculties(),
  });
}

export function handleGitHubStart(config: AppConfig, now: Date): Response {
  if (!config.sessionSecret || !config.githubClientId || !config.githubClientSecret) {
    return json(503, {
      error: "oauth_unconfigured",
      message: "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SESSION_SECRET.",
    });
  }
  const state = issueState(config.sessionSecret, now.getTime());
  const oauth = createGitHubOAuthClient(config);
  return redirect(oauth.authorizationUrl(state), [stateCookie(config, state)]);
}

export async function handleGitHubCallback(
  request: Request,
  deps: AppDeps & { oauth?: GitHubOAuthClient },
): Promise<Response> {
  if (!deps.config.sessionSecret || !deps.config.githubClientId || !deps.config.githubClientSecret) {
    return json(503, { error: "oauth_unconfigured", message: "GitHub OAuth is not configured." });
  }
  const url = new URL(request.url);
  if (url.searchParams.get("error")) {
    return json(400, { error: "oauth_cancelled", message: "GitHub sign in was cancelled." });
  }
  const state = url.searchParams.get("state") ?? "";
  const cookie = readCookie(request, STATE_COOKIE) ?? "";
  const stateOk = cookie.length > 0 && hashesMatch(cookie, state) && readState(cookie, deps.config.sessionSecret, deps.now.getTime());
  if (!stateOk) {
    return json(400, { error: "bad_state", message: `Sign in expired. Start again at ${withBasePath("/api/auth/github")}.` });
  }
  const code = url.searchParams.get("code");
  if (!code) return json(400, { error: "missing_code", message: "GitHub did not return a code." });
  const oauth = deps.oauth ?? createGitHubOAuthClient(deps.config);
  const accessToken = await oauth.exchangeCode(code);
  const identity = await oauth.fetchIdentity(accessToken);
  try {
    const user = await completeGitHubLogin(deps.store, identity, deps.now);
    const session = sessionCookie(deps.config, issueSession(user.id, deps.config.sessionSecret, deps.now.getTime()));
    return redirect(withBasePath("/signed-in"), [session, clearCookie(deps.config, STATE_COOKIE)]);
  } catch (error) {
    if (error instanceof HttpError && error.code === "email_taken") {
      const user = await deps.store.getUserByLogin(identity.login);
      if (user) {
        const session = sessionCookie(deps.config, issueSession(user.id, deps.config.sessionSecret, deps.now.getTime()));
        return redirect(withBasePath("/signed-in?error=email_taken"), [session, clearCookie(deps.config, STATE_COOKIE)]);
      }
    }
    throw error;
  }
}

export function handleLogout(config: AppConfig): Response {
  return json(200, { ok: true }, new Headers({ "set-cookie": clearCookie(config, SESSION_COOKIE) }));
}

export async function handleVerifyRequest(request: Request, deps: AppDeps): Promise<Response> {
  const user = await requireUser(request, deps);
  const body = (await readJson(request)) as { email?: unknown };
  if (!body || typeof body !== "object" || typeof body.email !== "string") {
    throw new HttpError(400, "Send {\"email\":\"you@uwo.ca\"}.", "bad_json");
  }
  const result = await requestVerificationCode({
    store: deps.store,
    userId: user.id,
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
  const user = await requireUser(request, deps);
  const body = (await readJson(request)) as { email?: unknown; code?: unknown };
  if (!body || typeof body !== "object" || typeof body.email !== "string" || typeof body.code !== "string") {
    throw new HttpError(400, "Send {\"email\":\"you@uwo.ca\",\"code\":\"123456\"}.", "bad_json");
  }
  return json(
    200,
    await confirmVerificationCode({
      store: deps.store,
      userId: user.id,
      rawEmail: body.email,
      code: body.code,
      now: deps.now,
      codePepper: deps.config.codePepper,
    }),
  );
}

export async function handleMe(request: Request, deps: AppDeps): Promise<Response> {
  const user = await requireUser(request, deps);
  return json(200, await myAccount(deps.store, user, deps.config.publicAppUrl, deps.now));
}

export async function handleUpdateMe(request: Request, deps: AppDeps): Promise<Response> {
  const user = await requireUser(request, deps);
  const body = (await readJson(request)) as { faculty?: unknown; program?: unknown };
  if (!body || typeof body !== "object" || typeof body.faculty !== "string" || typeof body.program !== "string") {
    throw new HttpError(400, "Send {\"faculty\":\"science\",\"program\":\"computer-science\"}.", "bad_json");
  }
  const updated = await updateProfile(deps.store, user.id, body.faculty, body.program, deps.now);
  return json(200, await myAccount(deps.store, updated, deps.config.publicAppUrl, deps.now));
}

export async function handleLeaderboard(request: Request, deps: AppDeps): Promise<Response> {
  const url = new URL(request.url);
  const board = await buildLeaderboard({
    store: deps.store,
    periodRaw: url.searchParams.get("period"),
    facultyRaw: url.searchParams.get("faculty"),
    programRaw: url.searchParams.get("program"),
    viewerId: viewerId(request, deps.config, deps.now),
    publicAppUrl: deps.config.publicAppUrl,
    now: deps.now,
  });
  return json(200, board);
}

export async function handleProfile(login: string, request: Request, deps: AppDeps): Promise<Response> {
  if (!isGitHubLogin(login)) throw new HttpError(400, "That GitHub login is not valid.", "bad_login");
  const profile = await getPublicProfile({
    store: deps.store,
    login,
    viewerId: viewerId(request, deps.config, deps.now),
    publicAppUrl: deps.config.publicAppUrl,
    now: deps.now,
  });
  return json(200, profile);
}

export async function handleEndorse(login: string, request: Request, deps: AppDeps): Promise<Response> {
  if (!isGitHubLogin(login)) throw new HttpError(400, "That GitHub login is not valid.", "bad_login");
  const user = await requireUser(request, deps);
  const result = await toggleEndorsementForLogin(deps.store, user.id, login, deps.now, deps.config.publicAppUrl);
  return json(200, result);
}

export async function handleOpenBattle(request: Request, deps: AppDeps, rng: () => number = Math.random): Promise<Response> {
  const user = await requireUser(request, deps);
  const battle = await openBattle(deps.store, user.id, rng, deps.now, deps.config.publicAppUrl);
  return json(200, battle);
}

export async function handleGetBattle(id: string, deps: AppDeps): Promise<Response> {
  const battle = await deps.store.getBattle(id);
  if (!battle) throw new HttpError(404, "Battle not found.", "not_found");
  const left = await deps.store.getUserById(battle.leftUserId);
  const right = await deps.store.getUserById(battle.rightUserId);
  if (!left || !right) throw new HttpError(404, "Battle not found.", "not_found");
  return json(200, {
    battleId: battle.id,
    left: { login: left.login, elo: left.elo },
    right: { login: right.login, elo: right.elo },
  });
}

export async function handleVote(id: string, request: Request, deps: AppDeps): Promise<Response> {
  const user = await requireUser(request, deps);
  const body = (await readJson(request)) as { winnerId?: unknown; winnerLogin?: unknown };
  const winnerId = typeof body?.winnerId === "string" ? body.winnerId : undefined;
  const winnerLogin = typeof body?.winnerLogin === "string" ? body.winnerLogin : undefined;
  const result = await castVote({
    store: deps.store,
    voterId: user.id,
    battleId: id,
    winnerId,
    winnerLogin,
    now: deps.now,
    publicAppUrl: deps.config.publicAppUrl,
  });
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
