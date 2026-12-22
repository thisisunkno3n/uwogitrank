import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/db/memory";
import type { Board } from "@/server/actions";
import {
  handleAvatarDelete,
  handleEndorse,
  handleFaculties,
  handleLeaderboard,
  handleMe,
  handleOnboardingComplete,
  handleOpenBattle,
  handleProfile,
  handleProgramSearch,
  handleUpdateMe,
  handleVote,
} from "@/server/handlers";
import { PUBLIC_TAG, type PublicCache } from "@/server/publicCache";
import { respond } from "@/server/respond";
import { addStudent, appDeps, authedRequest, NOW, testConfig } from "./helpers";

const ORIGIN = "http://localhost:3000";
const config = testConfig();

/** Never expires on its own, so a missing purge shows up as a stale board. */
class StickyCache implements PublicCache {
  purges = 0;
  private boards = new Map<string, Promise<Board>>();
  board(key: string[], read: () => Promise<Board>) {
    const id = key.join("|");
    const found = this.boards.get(id) ?? read();
    this.boards.set(id, found);
    return found;
  }
  purge() {
    this.purges += 1;
    this.boards.clear();
  }
}

function countCalls(store: MemoryStore) {
  const calls: string[] = [];
  const counted = new Proxy(store, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(prop));
        return (value as (...inner: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { counted, calls };
}

function board(deps: Parameters<typeof handleLeaderboard>[1], query = "period=all") {
  return handleLeaderboard(new Request(`${ORIGIN}/api/leaderboard?${query}`), deps);
}

async function logins(deps: Parameters<typeof handleLeaderboard>[1], query?: string): Promise<string[]> {
  const body = (await (await board(deps, query)).json()) as { rows: { contributor: { login: string } }[] };
  return body.rows.map((row) => row.contributor.login);
}

describe("public response headers", () => {
  it("lets only this project's CDN hold the leaderboard and profiles, under a tag the server can purge", async () => {
    const store = new MemoryStore();
    await addStudent(store, "ada");
    const deps = appDeps(store, { config });
    for (const response of [await board(deps), await handleProfile("ada", deps)]) {
      expect(response.headers.get("vercel-cdn-cache-control")).toBe("public, s-maxage=30, stale-while-revalidate=300");
      expect(response.headers.get("vercel-cache-tag")).toBe(PUBLIC_TAG);
      // felixjeong.com proxies this app and is out of reach of the purge.
      expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("caches the static faculty and program lists for longer", () => {
    for (const response of [handleFaculties(), handleProgramSearch(new Request(`${ORIGIN}/api/programs/search?q=comp`))]) {
      expect(response.headers.get("vercel-cdn-cache-control")).toContain("s-maxage=86400");
      expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    }
  });

  it("never caches a private response or an error", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    const deps = appDeps(store, { config });
    const me = await handleMe(authedRequest(`${ORIGIN}/api/me`, ada.id, config), deps);
    const missing = await handleProfile("nobody", deps).catch(respond);
    const invalid = await board(deps, "period=decade").catch(respond);
    expect([me.status, missing.status, invalid.status]).toEqual([200, 404, 400]);
    for (const response of [me, missing, invalid]) {
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("vercel-cdn-cache-control")).toBeNull();
    }
  });

  it("sends every visitor the same body and tells the viewer about their endorsements in /api/me", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    await addStudent(store, "grace");
    const deps = appDeps(store, { config });
    await handleEndorse("grace", authedRequest(ORIGIN, ada.id, config, { method: "POST" }), deps);
    const signedIn = await handleLeaderboard(authedRequest(`${ORIGIN}/api/leaderboard?period=all`, ada.id, config), deps);
    expect(await signedIn.text()).toBe(await (await board(deps)).text());
    const me = (await (await handleMe(authedRequest(ORIGIN, ada.id, config), deps)).json()) as { endorsed: string[] };
    expect(me.endorsed).toEqual(["grace"]);
  });
});

describe("invalidation", () => {
  it("shows a new student on a cached leaderboard as soon as they finish onboarding", async () => {
    const store = new MemoryStore();
    const publicCache = new StickyCache();
    const deps = appDeps(store, { config, publicCache });
    await addStudent(store, "ada");
    const pending = await addStudent(store, "newcomer", { faculty: "science", program: "computer-science", onboarded: false });
    expect(await logins(deps)).toEqual(["ada"]);
    await handleOnboardingComplete(authedRequest(ORIGIN, pending.id, config, { method: "POST" }), deps);
    expect((await logins(deps)).sort()).toEqual(["ada", "newcomer"]);
  });

  it("purges after profile edits, photo changes, endorsements, and votes, and not after reads", async () => {
    const store = new MemoryStore();
    const publicCache = new StickyCache();
    const deps = appDeps(store, { config, publicCache });
    const ada = await addStudent(store, "ada");
    await addStudent(store, "grace");
    await addStudent(store, "linus");
    const as = (init: RequestInit) => authedRequest(ORIGIN, ada.id, config, init);

    await board(deps);
    await handleProfile("grace", deps);
    await handleMe(as({}), deps);
    expect(publicCache.purges).toBe(0);

    await handleUpdateMe(as({ method: "PATCH", body: JSON.stringify({ fullName: "Ada L" }) }), deps);
    expect(publicCache.purges).toBe(1);
    await handleAvatarDelete(as({ method: "DELETE" }), deps);
    expect(publicCache.purges).toBe(2);
    await handleEndorse("grace", as({ method: "POST" }), deps);
    expect(publicCache.purges).toBe(3);

    const battle = (await (await handleOpenBattle(as({ method: "POST" }), deps, () => 0)).json()) as {
      battleId: string;
      left: { contributor: { login: string } };
    };
    expect(publicCache.purges).toBe(3);
    await handleVote(battle.battleId, as({ method: "POST", body: JSON.stringify({ winnerLogin: battle.left.contributor.login }) }), deps);
    expect(publicCache.purges).toBe(4);
  });

  it("does not purge when a write is refused", async () => {
    const store = new MemoryStore();
    const publicCache = new StickyCache();
    const deps = appDeps(store, { config, publicCache });
    const ada = await addStudent(store, "ada");
    await expect(handleEndorse("ada", authedRequest(ORIGIN, ada.id, config, { method: "POST" }), deps)).rejects.toBeTruthy();
    expect(publicCache.purges).toBe(0);
  });
});

describe("database round trips", () => {
  it("answers the leaderboard, a profile, and /api/me with one store call each", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    const { counted, calls } = countCalls(store);
    const deps = appDeps(counted, { config });
    await board(deps, "period=7d&faculty=science");
    expect(calls.splice(0)).toEqual(["listBoardEntries"]);
    await handleProfile("ada", deps);
    expect(calls.splice(0)).toEqual(["getPublicEntry"]);
    await handleMe(authedRequest(ORIGIN, ada.id, config), deps);
    expect(calls.splice(0)).toEqual(["getAccount"]);
  });

  it("serves every filter of a period from one cached board, and ranks within the filter", async () => {
    const store = new MemoryStore();
    await addStudent(store, "ada", { elo: 1900 });
    await addStudent(store, "eng", { elo: 1500, faculty: "engineering", program: "software-engineering" });
    const { counted, calls } = countCalls(store);
    const deps = appDeps(counted, { config, publicCache: new StickyCache() });
    expect(await logins(deps)).toEqual(["ada", "eng"]);
    const filtered = (await (await board(deps, "period=all&faculty=engineering")).json()) as { rows: { rank: number }[] };
    expect(filtered.rows.map((row) => row.rank)).toEqual([1]);
    expect(await logins(deps, "period=all&faculty=science")).toEqual(["ada"]);
    expect(calls).toEqual(["listBoardEntries"]);
  });
});

describe("deployment config", () => {
  it("runs functions in one region, next to the us-west-2 database", async () => {
    const vercel = JSON.parse(await readFile(path.join(process.cwd(), "vercel.json"), "utf8")) as { regions: string[] };
    // The Hobby plan rejects more than one.
    expect(vercel.regions).toEqual(["pdx1"]);
  });
});
