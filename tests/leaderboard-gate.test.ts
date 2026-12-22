import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/db/memory";
import { postgresClientOptions } from "@/db/createStore";
import { DatabaseTimeoutError, withTimeout } from "@/db/timeout";
import { isPubliclyListed } from "@/domain/profile";
import { buildLeaderboard, getPublicProfile, toggleEndorsementForLogin, updateMyProfile } from "@/server/actions";
import { earlyGitHubCallbackRedirect, handleGitHubCallback, handleLeaderboard } from "@/server/handlers";
import { respond } from "@/server/respond";
import { addStudent, appDeps, authedRequest, NOW, testConfig } from "./helpers";
import { handleOnboardingComplete } from "@/server/handlers";

class HangingStore extends MemoryStore {
  override async listPublicUsers(): Promise<never> {
    await new Promise(() => undefined);
    throw new Error("unreachable");
  }
}

class FailingStore extends MemoryStore {
  override async listPublicUsers(): Promise<never> {
    throw Object.assign(new Error("connect timeout"), { code: "CONNECT_TIMEOUT" });
  }
}

describe("leaderboard onboarding gate", () => {
  it("hides a verified student until POST /api/me/onboarding/complete succeeds", async () => {
    const store = new MemoryStore();
    const pending = await addStudent(store, "derrick", {
      faculty: "science",
      program: "computer-science",
      onboarded: false,
    });
    await updateMyProfile(store, pending.id, { fullName: "Derrick Ha", alias: "d" }, NOW);
    const hidden = await store.getUserById(pending.id);
    expect(hidden?.verifiedAt).toBeTruthy();
    expect(hidden?.facultySlug).toBe("science");
    expect(hidden?.onboardingCompletedAt).toBeNull();
    expect(isPubliclyListed(hidden)).toBe(false);

    const before = await buildLeaderboard({
      store,
      periodRaw: "all",
      facultyRaw: null,
      programRaw: null,
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(before.rows.map((row) => row.contributor.login)).toEqual([]);
    await expect(
      getPublicProfile({
        store,
        login: "derrick",
        viewerId: null,
        publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
        now: NOW,
      }),
    ).rejects.toMatchObject({ status: 404 });

    const config = testConfig();
    const done = await handleOnboardingComplete(
      authedRequest("http://localhost:3000/api/me/onboarding/complete", pending.id, config, { method: "POST" }),
      appDeps(store, { config, now: NOW }),
    );
    expect(done.status).toBe(200);

    const after = await handleLeaderboard(
      new Request("http://localhost:3000/api/leaderboard?period=all"),
      appDeps(store, { config, now: NOW }),
    );
    const body = (await after.json()) as { rows: { contributor: { login: string } }[] };
    expect(body.rows.map((row) => row.contributor.login)).toEqual(["derrick"]);
    const profile = await getPublicProfile({
      store,
      login: "derrick",
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(profile.contributor.login).toBe("derrick");
  });

  it("does not treat GitHub verification or a profile save as joining the board", async () => {
    const store = new MemoryStore();
    const user = await addStudent(store, "casey", { onboarded: false });
    expect(user.verifiedAt).toBeTruthy();
    expect(user.onboardingCompletedAt).toBeNull();
    await updateMyProfile(store, user.id, { faculty: "science", program: "computer-science" }, NOW);
    const board = await buildLeaderboard({
      store,
      periodRaw: "all",
      facultyRaw: null,
      programRaw: null,
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(board.rows).toEqual([]);
    const listed = await addStudent(store, "listed");
    await expect(
      toggleEndorsementForLogin(store, user.id, "listed", NOW, "https://felixjeong.com/lab/uwogitrank"),
    ).rejects.toMatchObject({ status: 403, code: "onboarding_incomplete" });
  });

  it("returns 503 instead of hanging when the database fails or stalls", async () => {
    const config = testConfig();
    const failed = await handleLeaderboard(
      new Request("http://localhost:3000/api/leaderboard?period=all"),
      appDeps(new FailingStore(), { config, now: NOW }),
    ).catch((error: unknown) => respond(error));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ error: "database_unavailable" });

    await expect(withTimeout(new Promise(() => undefined), 20)).rejects.toBeInstanceOf(DatabaseTimeoutError);

    const hanging = handleLeaderboard(
      new Request("http://localhost:3000/api/leaderboard?period=all"),
      appDeps(new HangingStore(), { config, now: NOW }),
    );
    const started = Date.now();
    const timed = await hanging.catch((error: unknown) => respond(error));
    expect(Date.now() - started).toBeLessThan(9_000);
    expect(Date.now() - started).toBeGreaterThan(7_000);
    expect(timed.status).toBe(503);
    expect(await timed.json()).toMatchObject({ error: "database_unavailable" });
  }, 12_000);

  it("keeps GitHub OAuth errors on the join page", async () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const cancelled = await handleGitHubCallback(
      new Request("http://localhost:3000/api/auth/github/callback?error=access_denied"),
      appDeps(new MemoryStore(), { config, now: NOW }),
    );
    expect(cancelled.status).toBe(302);
    expect(cancelled.headers.get("location")).toBe("/lab/uwogitrank/join?error=oauth_cancelled");
  });

  it("redirects a cancelled GitHub sign in without opening the database", () => {
    const config = testConfig({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const cancelled = earlyGitHubCallbackRedirect(
      new Request("http://localhost:3000/api/auth/github/callback?error=access_denied"),
      config,
      NOW,
    );
    expect(cancelled?.status).toBe(302);
    expect(cancelled?.headers.get("location")).toBe("/lab/uwogitrank/join?error=oauth_cancelled");
  });
});

describe("postgres pooler settings", () => {
  it("disables prepared statements and pipelining for the Supabase transaction pooler", () => {
    const options = postgresClientOptions(testConfig({ DATABASE_URL: "postgresql://example" }));
    expect(options.prepare).toBe(false);
    expect(options.max).toBe(1);
    expect(options.max_pipeline).toBe(1);
    expect(options.connect_timeout).toBe(8);
    expect(options.idle_timeout).toBe(5);
    expect(options.fetch_types).toBe(false);
  });
});
