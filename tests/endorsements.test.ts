import { describe, expect, it } from "vitest";
import { HttpError } from "@/domain/http";
import { MemoryStore } from "@/db/memory";
import { buildLeaderboard, myAccount, toggleEndorsementForLogin } from "@/server/actions";
import { addStudent, NOW, saveSnapshot, saveStats } from "./helpers";

describe("endorsements", () => {
  it("toggles one endorsement per student and refuses self endorsement", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    const grace = await addStudent(store, "grace");
    const first = await toggleEndorsementForLogin(store, ada.id, "grace", NOW, "https://felixjeong.com/lab/uwogitrank");
    expect(first).toMatchObject({ endorsed: true, count: 1 });
    const second = await toggleEndorsementForLogin(store, ada.id, "grace", NOW, "https://felixjeong.com/lab/uwogitrank");
    expect(second).toMatchObject({ endorsed: false, count: 0 });
    const third = await toggleEndorsementForLogin(store, ada.id, "grace", NOW, "https://felixjeong.com/lab/uwogitrank");
    expect(third.count).toBe(1);
    await expect(toggleEndorsementForLogin(store, ada.id, "ada", NOW, "https://felixjeong.com/lab/uwogitrank")).rejects.toMatchObject({
      code: "self_endorse",
      status: 400,
    });
    await expect(store.toggleEndorsement(ada.id, ada.id, NOW)).rejects.toMatchObject({ code: "self" });
  });

  it("lets each verified student endorse once, and blocks unverified students", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada");
    const grace = await addStudent(store, "grace");
    const linus = await addStudent(store, "linus", { verified: false });
    await toggleEndorsementForLogin(store, ada.id, "grace", NOW, "https://felixjeong.com/lab/uwogitrank");
    const also = await toggleEndorsementForLogin(store, grace.id, "ada", NOW, "https://felixjeong.com/lab/uwogitrank");
    expect(also.count).toBe(1);
    await expect(toggleEndorsementForLogin(store, linus.id, "ada", NOW, "https://felixjeong.com/lab/uwogitrank")).rejects.toBeInstanceOf(HttpError);
    const counts = await store.endorsementCounts([ada.id, grace.id]);
    expect(counts.get(grace.id)).toBe(1);
    expect(counts.get(ada.id)).toBe(1);
  });

  it("adds 3 points immediately in the weekly and all time scores", async () => {
    const store = new MemoryStore();
    const ada = await addStudent(store, "ada", { faculty: "science", program: "computer-science" });
    const grace = await addStudent(store, "grace", { faculty: "science", program: "computer-science" });
    await saveStats(store, grace.id, { stars: 10 });
    await saveSnapshot(store, grace, "2026-12-05", { stars: 10 });
    await toggleEndorsementForLogin(store, ada.id, "grace", NOW, "https://felixjeong.com/lab/uwogitrank");
    const week = await buildLeaderboard({
      store,
      periodRaw: "7d",
      facultyRaw: null,
      programRaw: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    const all = await buildLeaderboard({
      store,
      periodRaw: "all",
      facultyRaw: null,
      programRaw: null,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      now: NOW,
    });
    const weekly = week.rows.find((row) => row.contributor.login === "grace");
    const lifetime = all.rows.find((row) => row.contributor.login === "grace");
    expect(weekly?.endorse).toEqual({ count: 1, endorsedByMe: false });
    expect((await myAccount(store, ada.id)).endorsed).toEqual(["grace"]);
    expect((await myAccount(store, grace.id)).endorsed).toEqual([]);
    expect(weekly?.score).toBe(3);
    expect(lifetime?.score).toBe(103);
    expect(weekly?.breakdown.endorsements).toBe(lifetime?.breakdown.endorsements);
  });
});
