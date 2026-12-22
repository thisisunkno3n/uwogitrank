import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { narrowBoard, withMyEndorsements } from "@/ui/board";
import type { LeaderboardResponse, LeaderboardRow, MyAccount } from "@/ui/types";

type Call = { url: string; init: RequestInit };
let calls: Call[];
let respond: (url: string) => Response | Promise<Response>;

/** Fresh modules, because the caches live for as long as the page does. */
async function client() {
  vi.resetModules();
  return {
    api: await import("@/ui/api"),
    cache: await import("@/ui/cache"),
    viewer: await import("@/ui/viewer"),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T12:00:00Z") });
  calls = [];
  respond = () => Response.json({});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("client response cache", () => {
  it("shares one request between callers and serves repeats from memory", async () => {
    const { cache } = await client();
    const fetcher = vi.fn(async () => "board");
    await Promise.all([cache.load("a", fetcher), cache.load("a", fetcher)]);
    await cache.load("a", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.peek("a")).toBe("board");
  });

  it("keeps showing the old copy while a stale one refreshes, and after a failed refresh", async () => {
    const { cache } = await client();
    await cache.load("a", async () => "old");
    vi.advanceTimersByTime(cache.FRESH_MS + 1);
    const next = deferred<string>();
    const loading = cache.load("a", () => next.promise);
    expect(cache.peek("a")).toBe("old");
    next.resolve("new");
    await loading;
    expect(cache.peek("a")).toBe("new");
    vi.advanceTimersByTime(cache.FRESH_MS + 1);
    await cache.load("a", () => Promise.reject(new Error("offline")));
    expect(cache.peek("a")).toBe("new");
  });

  it("ignores a response that was requested before a write", async () => {
    const { cache } = await client();
    const early = deferred<string>();
    const loading = cache.load("a", () => early.promise);
    cache.expireAll();
    await cache.load("a", async () => "after the write");
    early.resolve("before the write");
    await loading;
    expect(cache.peek("a")).toBe("after the write");
  });
});

describe("public requests", () => {
  it("may use the HTTP cache, except private ones, and use a new URL after this browser's own write", async () => {
    const { api } = await client();
    await api.getLeaderboard("all", null, null);
    await api.getMe();
    expect(calls.map((call) => [call.url, call.init.cache])).toEqual([
      ["/lab/uwogitrank/api/leaderboard?period=all", "default"],
      ["/lab/uwogitrank/api/me", "no-store"],
    ]);
    await api.completeOnboarding();
    await api.getLeaderboard("all", null, null);
    await api.getProfile("ada");
    expect(calls[3]?.url).toMatch(/\?period=all&fresh=\d+$/);
    expect(calls[4]?.url).toMatch(/\/profiles\/ada\?fresh=\d+$/);
    vi.advanceTimersByTime(60_001);
    await api.getLeaderboard("all", null, null);
    expect(calls[5]?.url).toBe("/lab/uwogitrank/api/leaderboard?period=all");
  });
});

describe("viewer across page switches", () => {
  it("asks /api/me once for many screens and again only after a minute", async () => {
    const { viewer } = await client();
    respond = () => Response.json({ login: "ada" });
    await Promise.all([viewer.loadViewer(), viewer.loadViewer()]);
    await viewer.loadViewer();
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(viewer.VIEWER_FRESH_MS + 1);
    await viewer.loadViewer();
    expect(calls).toHaveLength(2);
  });

  it("remembers being signed out, and retries after a server error", async () => {
    const { viewer } = await client();
    respond = () => Response.json({ error: "unauthenticated", message: "Sign in required." }, { status: 401 });
    await viewer.loadViewer();
    await viewer.loadViewer();
    expect(calls).toHaveLength(1);

    const second = await client();
    respond = () => Response.json({ error: "database_timeout", message: "Slow." }, { status: 503 });
    await second.viewer.loadViewer();
    await second.viewer.loadViewer();
    expect(calls).toHaveLength(3);
  });

  it("does not let a slow check overwrite an account the student just saved", async () => {
    const { viewer } = await client();
    const slow = deferred<Response>();
    respond = () => slow.promise;
    const loading = viewer.loadViewer();
    viewer.publishViewer({ login: "ada", endorsed: ["grace"] } as unknown as MyAccount);
    slow.resolve(Response.json({ login: "stale" }));
    await loading;
    await viewer.loadViewer();
    expect(calls).toHaveLength(1);
  });
});

describe("instant views from the cached board", () => {
  const row = (login: string, rank: number, faculty: string, secondary: string | null = null) =>
    ({
      rank,
      contributor: { login },
      faculty: { slug: faculty, name: faculty },
      program: { slug: "p", name: "p" },
      secondaryFaculty: secondary ? { slug: secondary, name: secondary } : null,
      secondaryProgram: null,
      endorse: { count: 0, endorsedByMe: false },
    }) as unknown as LeaderboardRow;
  const board = { rows: [row("a", 1, "science"), row("b", 2, "engineering"), row("c", 3, "engineering", "science")] } as unknown as LeaderboardResponse;

  it("filters by primary or secondary faculty and ranks again from one", () => {
    const science = narrowBoard(board, "science", "");
    expect(science?.rows.map((item) => [item.rank, item.contributor.login])).toEqual([
      [1, "a"],
      [2, "c"],
    ]);
    expect(narrowBoard(board, "law", "")).toBeNull();
  });

  it("marks only the rows this student endorsed", () => {
    const rows = withMyEndorsements(board.rows, { endorsed: ["B"] } as unknown as MyAccount);
    expect(rows.map((item) => item.endorse.endorsedByMe)).toEqual([false, true, false]);
    expect(withMyEndorsements(board.rows, null).some((item) => item.endorse.endorsedByMe)).toBe(false);
  });
});
