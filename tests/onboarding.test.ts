import { describe, expect, it } from "vitest";
import { PENDING_EMAIL_COOKIE, STATE_COOKIE, issuePendingEmail, issueState } from "@/auth/tokens";
import { MemoryStore } from "@/db/memory";
import { safeInternalPath } from "@/domain/profile";
import { MemoryVerificationCodeSink } from "@/email/sink";
import {
  handleGitHubCallback,
  handleGitHubStart,
  handleOnboardingComplete,
  handleOnboardingEmail,
} from "@/server/handlers";
import { addStudent, appDeps, authedRequest, NOW, testConfig } from "./helpers";

describe("email-first onboarding", () => {
  it("stores a pending @uwo.ca email in a signed cookie and rejects a taken address", async () => {
    const store = new MemoryStore();
    await addStudent(store, "taken");
    const config = testConfig();
    const deps = appDeps(store, { config, now: NOW });
    const ok = await handleOnboardingEmail(
      new Request("http://localhost:3000/api/onboarding/email", {
        method: "POST",
        body: JSON.stringify({ email: "NewStudent@uwo.ca" }),
      }),
      deps,
    );
    expect(ok.status).toBe(200);
    const cookie = ok.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${PENDING_EMAIL_COOKIE}=`);
    expect(cookie).toContain("Path=/lab/uwogitrank;");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Max-Age=900");
    await expect(
      handleOnboardingEmail(
        new Request("http://localhost:3000/api/onboarding/email", {
          method: "POST",
          body: JSON.stringify({ email: "taken@uwo.ca" }),
        }),
        deps,
      ),
    ).rejects.toMatchObject({ status: 409, code: "email_taken" });
    await expect(
      handleOnboardingEmail(
        new Request("http://localhost:3000/api/onboarding/email", {
          method: "POST",
          body: JSON.stringify({ email: "student@ivey.ca" }),
        }),
        deps,
      ),
    ).rejects.toMatchObject({ status: 400, code: "not_uwo" });
  });

  it("accepts a safe next path and ignores open redirects", () => {
    expect(safeInternalPath("/join")).toBe("/join");
    expect(safeInternalPath("https://evil.example")).toBeNull();
    expect(safeInternalPath("//evil.example")).toBeNull();
    expect(safeInternalPath("/\\evil")).toBeNull();
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const start = handleGitHubStart(
      config,
      NOW,
      new Request("http://localhost:3000/api/auth/github?next=https://evil.example"),
    );
    const setCookie = start.headers.get("set-cookie") ?? "";
    const state = decodeURIComponent(setCookie.split(";")[0]?.split("=")[1] ?? "");
    expect(state).toBeTruthy();
    const join = handleGitHubStart(config, NOW, new Request("http://localhost:3000/api/auth/github?next=/join"));
    expect(join.status).toBe(302);
  });

  it("auto-verifies when GitHub already has the pending @uwo.ca email and redirects to /join", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const store = new MemoryStore();
    const state = issueState(config.sessionSecret, NOW.getTime(), "/join");
    const pending = issuePendingEmail("octo@uwo.ca", config.sessionSecret, NOW.getTime());
    const response = await handleGitHubCallback(
      new Request(`http://localhost:3000/api/auth/github/callback?code=abc&state=${encodeURIComponent(state)}`, {
        headers: {
          cookie: `${STATE_COOKIE}=${encodeURIComponent(state)}; ${PENDING_EMAIL_COOKIE}=${encodeURIComponent(pending)}`,
        },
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
    expect((await store.getUserByLogin("octocat"))?.verifiedAt).toBeTruthy();
    const cookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
    expect(cookies.join(";")).toContain(`${PENDING_EMAIL_COOKIE}=`);
    expect(cookies.join(";")).toContain("Max-Age=0");
  });

  it("sends a verification code to the pending email when GitHub has no verified @uwo.ca address", async () => {
    const store = new MemoryStore();
    const sink = new MemoryVerificationCodeSink();
    const config = testConfig({
      DEV_CODE_SINK: "1",
      GITHUB_CLIENT_ID: "id",
      GITHUB_CLIENT_SECRET: "secret",
    });
    const state = issueState(config.sessionSecret, NOW.getTime(), "/join");
    const pending = issuePendingEmail("newstudent@uwo.ca", config.sessionSecret, NOW.getTime());
    const response = await handleGitHubCallback(
      new Request(`http://localhost:3000/api/auth/github/callback?code=abc&state=${encodeURIComponent(state)}`, {
        headers: {
          cookie: `${STATE_COOKIE}=${encodeURIComponent(state)}; ${PENDING_EMAIL_COOKIE}=${encodeURIComponent(pending)}`,
        },
      }),
      {
        ...appDeps(store, { config, sink, now: NOW }),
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
    expect((await store.getUserByLogin("newstudent"))?.verifiedAt).toBeNull();
    expect((await sink.read("newstudent@uwo.ca"))?.code).toMatch(/^\d{6}$/);
  });

  it("sends an unfinished GitHub login back to /join under the base path", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const start = handleGitHubStart(config, NOW);
    expect(start.headers.get("location")).toContain("github.com/login/oauth/authorize");
    const state = issueState(config.sessionSecret, NOW.getTime());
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
            githubId: 9,
            login: "plain",
            displayName: "Plain",
            avatarUrl: null,
            htmlUrl: "https://github.com/plain",
            emails: [],
          }),
        },
      },
    );
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/join");
  });

  it("sends a finished student back to /signed-in after a plain GitHub login", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const state = issueState(config.sessionSecret, NOW.getTime());
    const store = new MemoryStore();
    const student = await addStudent(store, "plain");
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
            githubId: student.githubId,
            login: "plain",
            displayName: "Plain",
            avatarUrl: null,
            htmlUrl: "https://github.com/plain",
            emails: [{ email: "plain@uwo.ca", verified: true, primary: true }],
          }),
        },
      },
    );
    expect(response.headers.get("location")).toBe("/lab/uwogitrank/signed-in");
  });

  it("marks onboarding complete only after verification and a primary program", async () => {
    const store = new MemoryStore();
    const unverified = await addStudent(store, "early", { verified: false });
    const config = testConfig();
    const deps = appDeps(store, { config, now: NOW });
    await expect(
      handleOnboardingComplete(
        authedRequest("http://localhost:3000/api/me/onboarding/complete", unverified.id, config, { method: "POST" }),
        deps,
      ),
    ).rejects.toMatchObject({ status: 403 });
    const ready = await addStudent(store, "ready", {
      faculty: "science",
      program: "computer-science",
      onboarded: false,
    });
    const done = await handleOnboardingComplete(
      authedRequest("http://localhost:3000/api/me/onboarding/complete", ready.id, config, { method: "POST" }),
      deps,
    );
    expect(done.status).toBe(200);
    const body = (await done.json()) as { onboarding: { completed: boolean; nextStep: string } };
    expect(body.onboarding).toMatchObject({ completed: true, nextStep: "done" });
  });
});
