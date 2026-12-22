import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listFaculties, resolveFaculty, resolveProgram } from "@/domain/faculties";
import { MemoryStore } from "@/db/memory";
import { redactSecrets, refreshDueUsers } from "@/jobs/refresh";
import { continuationUrl, CRON_MAX_CHAIN, handleCron } from "@/server/cronHandler";
import { addStudent, NOW, testConfig } from "./helpers";

describe("nightly refresh", () => {
  it("stores a snapshot and skips students already fetched today", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    await addStudent(store, "grace", { verified: false });
    const github = {
      fetchPublicStats: async () => ({
        stars: 2,
        mergedPrs: 1,
        commits: 4,
        starsCapped: false,
        mergedPrsCapped: false,
        commitsCapped: false,
      }),
    };
    const first = await refreshDueUsers({ store, github, now: NOW, limit: 10, timeBudgetMs: 5_000 });
    expect(first.updated).toEqual(["ada"]);
    expect(first.remaining).toBe(0);
    const snapshots = await store.listSnapshots(ada.id);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ capturedOn: "2026-12-12", stars: 2, mergedPrs: 1, commits: 4, rankScore: 29 });
    const second = await refreshDueUsers({ store, github, now: NOW, limit: 10, timeBudgetMs: 5_000 });
    expect(second.updated).toEqual([]);
  });

  it("records a failure without writing a snapshot", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    const github = { fetchPublicStats: async () => { throw new Error("Bearer ghp_secret rate limit"); } };
    const report = await refreshDueUsers({ store, github, now: NOW, limit: 10, timeBudgetMs: 5_000 });
    expect(report.failed[0]?.message).toBe("Bearer [redacted] rate limit");
    expect(report.failed[0]?.message).not.toContain("ghp_secret");
    expect(await store.listSnapshots(ada.id)).toEqual([]);
    expect(await store.countUsersDueForRefresh("2026-12-12")).toBe(0);
    expect(redactSecrets("github_pat_abc")).toBe("[redacted]");
  });

  it("protects the cron route and continues only to its own app URL", async () => {
    const store = new MemoryStore();
    await addStudent(store, "ada");
    const calls: string[] = [];
    const base = {
      openStore: () => store,
      openGitHub: () => ({ fetchPublicStats: async () => { throw new Error("should not fetch"); } }),
      now: () => NOW,
      timeBudgetMs: 0,
      limit: 10,
      continueJob: async (url: string) => { calls.push(url); },
    };
    const secret = "test-cron-secret";
    const authed = { headers: { authorization: `Bearer ${secret}` } };
    expect((await handleCron(new Request("http://localhost:3000/api/cron/github-refresh"), { ...base, config: testConfig({ CRON_SECRET: "" }) })).status).toBe(503);
    expect((await handleCron(new Request("http://localhost:3000/api/cron/github-refresh"), { ...base, config: testConfig({ CRON_SECRET: secret }) })).status).toBe(401);
    const started = await handleCron(new Request("http://localhost:3000/api/cron/github-refresh", authed), {
      ...base,
      config: testConfig({ CRON_SECRET: secret, GITHUB_TOKEN: "token", APP_URL: "http://localhost:3000" }),
      openGitHub: () => ({
        fetchPublicStats: async () => ({ stars: 0, mergedPrs: 0, commits: 0, starsCapped: false, mergedPrsCapped: false, commitsCapped: false }),
      }),
    });
    const body = await started.json();
    expect(body.continued).toBe(true);
    expect(calls[0]).toBe("http://localhost:3000/lab/uwogitrank/api/cron/github-refresh?chain=1");
    expect(continuationUrl("https://app.example/lab/uwogitrank", 1)).toBe("https://app.example/lab/uwogitrank/api/cron/github-refresh?chain=1");
    expect(continuationUrl("https://app.example/lab/uwogitrank/", 1)).toBe("https://app.example/lab/uwogitrank/api/cron/github-refresh?chain=1");
    expect(continuationUrl("http://evil.example", 1)).toBeNull();
    expect(CRON_MAX_CHAIN).toBe(30);
    const capped = await handleCron(new Request("http://localhost:3000/api/cron/github-refresh?chain=30", authed), {
      ...base,
      config: testConfig({ CRON_SECRET: secret, GITHUB_TOKEN: "token", APP_URL: "http://localhost:3000" }),
    });
    expect((await capped.json()).continued).toBe(false);
  });
});

describe("catalog and schema", () => {
  it("puts Computer Science under Science and keeps the starter list short", () => {
    const names = listFaculties().map((faculty) => faculty.name);
    expect(names).toEqual([
      "Arts & Humanities",
      "Education",
      "Engineering",
      "Health Sciences",
      "Information and Media Studies",
      "Ivey Business School",
      "Law",
      "Music",
      "Nursing",
      "Schulich School of Medicine and Dentistry",
      "Science",
      "Social Science",
    ]);
    const science = resolveFaculty("science");
    expect(resolveProgram(science!, "computer-science")?.name).toBe("Computer Science");
    expect(listFaculties().some((faculty) => faculty.name === "Computer Science")).toBe(false);
    for (const faculty of listFaculties()) {
      expect(faculty.programs.some((program) => program.name === "Other")).toBe(true);
    }
  });

  it("keeps the Supabase migration free of secrets and locks the public API out", async () => {
    const sql = await readFile(path.join(process.cwd(), "supabase/migrations/20261212120000_init.sql"), "utf8");
    expect(sql.toLowerCase()).toContain("enable row level security");
    expect(sql).toContain("endorser_id <> endorsee_id");
    expect(sql).toContain("elo integer not null default 1200");
    expect(sql).toContain("primary key (user_id, captured_on)");
    expect(sql).not.toMatch(/ghp_|github_pat_|sk_live|service_role/);
    const profileSql = await readFile(
      path.join(process.cwd(), "supabase/migrations/20261222180000_profile_onboarding.sql"),
      "utf8",
    );
    expect(profileSql).toContain("add column if not exists full_name");
    expect(profileSql).toContain("onboarding_completed_at = coalesce(verified_at, now())");
    expect(profileSql.toLowerCase()).toContain("enable row level security");
    expect(profileSql).not.toMatch(/ghp_|github_pat_|sk_live/);
    const vercel = JSON.parse(await readFile(path.join(process.cwd(), "vercel.json"), "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    expect(vercel.crons).toEqual([{ path: "/lab/uwogitrank/api/cron/github-refresh", schedule: "0 7 * * *" }]);
  });
});
