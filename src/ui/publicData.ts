"use client";

import { useEffect, useMemo } from "react";
import { getLeaderboard, getProfile, toggleEndorse } from "@/ui/api";
import { findRow, narrowBoard, sameLogin } from "@/ui/board";
import { load, patch, peek, useResource } from "@/ui/cache";
import { leaderboardPath, PERIODS } from "@/ui/query";
import type { LeaderboardResponse, LeaderboardRow, PublicProfile } from "@/ui/types";
import { setEndorsed } from "@/ui/viewer";

const BOARD_PREFIX = "/api/leaderboard";
const PROFILE_PREFIX = "/api/profiles/";

function loadBoard(period: string, maxAge?: number) {
  return load(leaderboardPath(period, null, null), () => getLeaderboard(period, null, null), maxAge);
}

/** Fetch the all time board before anyone opens it. */
export function useWarmBoard() {
  useEffect(() => {
    void loadBoard("all");
  }, []);
}

/** One leaderboard view. A filter that has not been fetched yet is cut from the period's full board. */
export function useBoard(period: string, faculty = "", program = "") {
  const board = useResource(leaderboardPath(period, faculty || null, program || null), () =>
    getLeaderboard(period, faculty || null, program || null),
  );
  const { data } = board;
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded) return;
    for (const item of PERIODS) void loadBoard(item.id, Infinity);
  }, [loaded]);
  const instant = useMemo(() => {
    if (data || !(faculty || program)) return data;
    const everyone = peek<LeaderboardResponse>(leaderboardPath(period, null, null));
    return everyone && narrowBoard(everyone, faculty, program);
  }, [data, period, faculty, program]);
  return { ...board, data: instant };
}

/** A profile. Someone already on the loaded board is drawn from their row while the full copy loads. */
export function useProfile(login: string) {
  const board = useBoard("all");
  const profile = useResource<PublicProfile>(`${PROFILE_PREFIX}${login}`, () => getProfile(login));
  const row = findRow(board.data?.rows ?? [], login);
  return {
    profile: profile.data ?? row,
    rank: row && board.data ? { rank: row.rank, total: board.data.rows.length } : null,
    error: profile.error,
  };
}

/** Toggle an endorsement and show it everywhere at once. Scores and ranks follow from the refetch. */
export async function endorse(login: string) {
  const result = await toggleEndorse(login);
  const update = <T extends LeaderboardRow>(row: T): T =>
    sameLogin(row.contributor.login, login)
      ? {
          ...row,
          endorse: { ...row.endorse, count: result.count },
          breakdown: { ...row.breakdown, endorsements: result.count },
        }
      : row;
  setEndorsed(login, result.endorsed);
  patch<LeaderboardResponse>(BOARD_PREFIX, (board) => ({ ...board, rows: board.rows.map(update) }));
  patch<PublicProfile>(PROFILE_PREFIX, (profile) => ({ ...update(profile), ...(sameLogin(profile.contributor.login, login) ? { score: result.score } : {}) }));
}
