import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/db/memory";
import { buildLeaderboard } from "@/server/actions";
import { handleLeaderboard } from "@/server/handlers";
import { addStudent, appDeps, NOW, saveSnapshot, saveStats, testConfig } from "./helpers";

describe("leaderboard snapshot deltas", () => {
  it("scores the period from stored nightly snapshots", async () => {
    const store = new MemoryStore();
    const veteran = await addStudent(store, "veteran", { faculty: "science", program: "computer-science" });
    const newbie = await addStudent(store, "newbie", { faculty: "engineering", program: "software-engineering" });
    const quiet = await addStudent(store, "quiet", { faculty: "science", program: "physics" });
    await saveStats(store, veteran.id, { stars: 12, mergedPrs: 3, commits: 9 });
    await saveSnapshot(store, veteran, "2026-12-01", { stars: 4, mergedPrs: 1, commits: 2 });
    await saveSnapshot(store, veteran, "2026-12-05", { stars: 10, mergedPrs: 2, commits: 5 });
    await saveStats(store, newbie.id, { stars: 101 });
    await saveSnapshot(store, newbie, "2026-12-11", { stars: 100 });
    await saveStats(store, quiet.id, { stars: 50 });

    const week = await buildLeaderboard({
      store,
      periodRaw: "7d",
      facultyRaw: "Science",
      programRaw: null,
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(week.faculty).toBe("science");
    expect(week.rows.map((row) => row.contributor.login)).toEqual(["veteran", "quiet"]);
    expect(week.rows[0]).toMatchObject({
      rank: 1,
      score: 29,
      program: { slug: "computer-science", name: "Computer Science" },
      share: { path: "/u/veteran", url: "https://felixjeong.com/lab/uwogitrank/u/veteran" },
    });
    expect(week.rows[0]?.breakdown).toMatchObject({ stars: 2, mergedPrs: 1, commits: 4, baselineOn: "2026-12-05" });
    expect(week.rows[1]?.score).toBe(0);

    const all = await buildLeaderboard({
      store,
      periodRaw: "all",
      facultyRaw: null,
      programRaw: "computer-science",
      viewerId: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    expect(all.rows).toHaveLength(1);
    expect(all.rows[0]?.score).toBe(12 * 10 + 3 * 5 + 9);

    const response = await handleLeaderboard(
      new Request("http://localhost:3000/api/leaderboard?period=7d"),
      appDeps(store, { config: testConfig(), now: NOW }),
    );
    const body = await response.json();
    expect(Object.keys(body.rows[0]).sort()).toEqual(
      [
        "breakdown",
        "contributor",
        "elo",
        "endorse",
        "faculty",
        "linkedinUrl",
        "program",
        "programLabel",
        "rank",
        "score",
        "secondaryFaculty",
        "secondaryProgram",
        "share",
        "websiteUrl",
        "xUrl",
      ].sort(),
    );
  });

  it("rejects an unknown period", async () => {
    await expect(
      handleLeaderboard(new Request("http://localhost:3000/api/leaderboard?period=weekly"), appDeps(new MemoryStore())),
    ).rejects.toMatchObject({ status: 400, code: "bad_period" });
  });
});
