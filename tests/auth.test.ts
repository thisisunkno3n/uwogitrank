import { describe, expect, it } from "vitest";
import { STATE_COOKIE, issueState, readSession, SESSION_COOKIE } from "@/auth/tokens";
import { readCookie } from "@/auth/cookies";
import { pickVerifiedUwoEmail } from "@/auth/uwoEmail";
import { readConfig } from "@/config";
import { isUwoEmail, normalizeUwoEmail } from "@/domain/emailAddress";
import { createStore } from "@/db/createStore";
import { HttpError } from "@/domain/http";
import { MemoryStore } from "@/db/memory";
import { MemoryVerificationCodeSink } from "@/email/sink";
import { handleGitHubCallback, handleGitHubStart, handleVerifyConfirm, handleVerifyRequest } from "@/server/handlers";
import { appDeps, authedRequest, NOW, testConfig } from "./helpers";

describe("Western email", () => {
  it("accepts only a real @uwo.ca address", () => {
    expect(normalizeUwoEmail(" Ada@UWO.ca ")).toBe("ada@uwo.ca");
    expect(isUwoEmail("a+b@uwo.ca")).toBe(true);
    for (const email of ["a@ivey.ca", "a@uwo.com", "a@notuwo.ca", "student@cs.uwo.ca", "a@uwo.ca.evil.com", "@uwo.ca", "a@uwo.ca.uk"]) {
      expect(isUwoEmail(email)).toBe(false);
    }
  });

  it("uses a verified GitHub @uwo.ca address and ignores the others", () => {
    expect(
      pickVerifiedUwoEmail([
        { email: "ada@gmail.com", verified: true, primary: true },
        { email: "ada@uwo.ca", verified: false, primary: false },
        { email: "ada.student@uwo.ca", verified: true, primary: false },
      ]),
    ).toBe("ada.student@uwo.ca");
  });
});

describe("GitHub sign in and one time codes", () => {
  it("verifies a student whose GitHub account already has a verified @uwo.ca email", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const start = handleGitHubStart(config, NOW);
    expect(start.status).toBe(302);
    const location = start.headers.get("location") ?? "";
    expect(location).toContain("scope=read%3Auser+user%3Aemail");
    expect(location).not.toContain("secret");
    expect(new URL(location).searchParams.get("redirect_uri")).toBe("http://localhost:3000/lab/uwogitrank/api/auth/github/callback");
    const setCookie = start.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("Path=/lab/uwogitrank;");
    const state = decodeURIComponent(setCookie.split(";")[0]?.split("=")[1] ?? "");
    const store = new MemoryStore();
    const response = await handleGitHubCallback(
      new Request(`http://localhost:3000/api/auth/github/callback?code=abc&state=${encodeURIComponent(state)}`, {
        headers: { cookie: `${STATE_COOKIE}=${encodeURIComponent(state)}` },
      }),
      {
        ...appDeps(store, { config, now: NOW }),
        oauth: {
          authorizationUrl: () => "https://github.com",
          exchangeCode: async () => "token",
          fetchIdentity: async () => ({
            githubId: 42,
            login: "octocat",
            displayName: "Octo",
            avatarUrl: null,
            htmlUrl: "https://github.com/octocat",
            emails: [{ email: "octo@uwo.ca", verified: true, primary: true }],
          }),
        },
      },
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/join");
    const session = readCookie(new Request("http://localhost/x", { headers: { cookie: response.headers.get("set-cookie") ?? "" } }), SESSION_COOKIE);
    expect(readSession(session ?? "", config.sessionSecret, NOW.getTime())?.uid).toBeTruthy();
    expect((await store.getUserByLogin("octocat"))?.verifiedAt).toBeTruthy();
  });

  it("confirms a one time code when GitHub has no verified @uwo.ca email", async () => {
    const store = new MemoryStore();
    const sink = new MemoryVerificationCodeSink();
    const config = testConfig({
      DEV_CODE_SINK: "1",
      GITHUB_CLIENT_ID: "id",
      GITHUB_CLIENT_SECRET: "secret",
    });
    const deps = appDeps(store, { config, sink, now: NOW });
    const response = await handleGitHubCallback(
      requestWithState(config),
      {
        ...deps,
        oauth: {
          authorizationUrl: () => "https://github.com",
          exchangeCode: async () => "token",
          fetchIdentity: async () => ({
            githubId: 7,
            login: "newstudent",
            displayName: null,
            avatarUrl: null,
            htmlUrl: null,
            emails: [{ email: "person@gmail.com", verified: true, primary: true }],
          }),
        },
      },
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/join");
    const user = await store.getUserByLogin("newstudent");
    expect(user?.verifiedAt).toBeNull();
    const requested = await handleVerifyRequest(
      authedRequest("http://localhost:3000/api/auth/verify/request", user!.id, config, {
        method: "POST",
        body: JSON.stringify({ email: "newstudent@uwo.ca" }),
      }),
      deps,
    );
    const payload = await requested.json();
    expect(payload).toMatchObject({ delivered: false, reason: "provider_unset", devSink: true });
    const saved = await sink.read("newstudent@uwo.ca");
    expect(saved?.code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(payload)).not.toContain(saved?.code);
    const confirmRequest = (code: string) =>
      authedRequest("http://localhost:3000/api/auth/verify/confirm", user!.id, config, {
        method: "POST",
        body: JSON.stringify({ email: "newstudent@uwo.ca", code }),
      });
    await expect(handleVerifyConfirm(confirmRequest("000000"), deps)).rejects.toMatchObject({ status: 400, code: "invalid" });
    const confirmed = await handleVerifyConfirm(confirmRequest(saved?.code ?? ""), deps);
    expect(confirmed.status).toBe(200);
    expect((await store.getUserByLogin("newstudent"))?.verifiedAt).toBeTruthy();
  });

  it("rejects a mismatched OAuth state by sending the student back to join", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const response = await handleGitHubCallback(
      new Request("http://localhost:3000/api/auth/github/callback?code=abc&state=nope"),
      appDeps(new MemoryStore(), { config, now: NOW }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/join?error=bad_state");
    expect(response.headers.get("content-type")).toBeNull();
  });

  it("sends a cancelled GitHub sign in back to join with a readable error", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const response = await handleGitHubCallback(
      new Request("http://localhost:3000/api/auth/github/callback?error=access_denied"),
      appDeps(new MemoryStore(), { config, now: NOW }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/join?error=oauth_cancelled");
  });

  it("keeps the dev code sink off in production", () => {
    const config = readConfig({ NODE_ENV: "production", VERCEL_ENV: "production", DEV_CODE_SINK: "1", ALLOW_MEMORY_STORE: "1" });
    expect(config.devCodeSink).toBe(false);
    expect(config.allowMemoryStore).toBe(false);
    expect(() => createStore(config)).toThrow(HttpError);
  });
});

function requestWithState(config: ReturnType<typeof testConfig>): Request {
  const state = issueState(config.sessionSecret, NOW.getTime());
  return new Request(`http://localhost:3000/api/auth/github/callback?code=abc&state=${encodeURIComponent(state)}`, {
    headers: { cookie: `${STATE_COOKIE}=${encodeURIComponent(state)}` },
  });
}
