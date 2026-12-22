import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/db/memory";
import { castVote, openBattle } from "@/server/actions";
import { addStudent, NOW } from "./helpers";

describe("battle mode", () => {
  it("shows two other students and applies one K=32 vote", async () => {
    const store = new MemoryStore();
    const voter = await addStudent(store, "voter");
    await addStudent(store, "left");
    await addStudent(store, "right");
    const battle = await openBattle(store, voter.id, () => 0, NOW, "https://felixjeong.com/lab/uwogitrank");
    expect(battle.left.contributor.login).not.toBe("voter");
    expect(battle.right.contributor.login).not.toBe("voter");
    expect(battle.left.contributor.login).not.toBe(battle.right.contributor.login);
    const voted = await castVote({
      store,
      voterId: voter.id,
      battleId: battle.battleId,
      winnerLogin: battle.left.contributor.login,
      now: NOW,
      publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
    });
    expect(voted.left.elo).toBe(1216);
    expect(voted.right.elo).toBe(1184);
    expect(voted.left.score).toBe(8);
    expect(voted.right.score).toBe(-8);
    await expect(
      castVote({
        store,
        voterId: voter.id,
        battleId: battle.battleId,
        winnerLogin: battle.left.contributor.login,
        now: NOW,
        publicAppUrl: "https://felixjeong.com/lab/uwogitrank",
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(openBattle(store, voter.id, () => 0, NOW, "https://felixjeong.com/lab/uwogitrank")).rejects.toMatchObject({
      code: "no_fresh_pair",
    });
  });
});
