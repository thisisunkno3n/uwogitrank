"use client";

import { useEffect, useState } from "react";
import { withBasePath } from "@/basePath";
import { getLeaderboard, getProfile, toggleEndorse } from "@/ui/api";
import { findRow, sameLogin } from "@/ui/board";
import { Frame } from "@/ui/Frame";
import { dayStamp, orUnset, personName } from "@/ui/format";
import { ScoreBreakdown } from "@/ui/guide";
import { Notice } from "@/ui/Notice";
import { ShareButton } from "@/ui/ShareButton";
import type { PublicProfile } from "@/ui/types";
import { useViewer } from "@/ui/viewer";

export function ProfileScreen({ login }: { login: string }) {
  const viewer = useViewer();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [rank, setRank] = useState<{ rank: number; total: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancel = false;
    setProfile(null);
    setRank(null);
    setError(null);
    getProfile(login)
      .then((next) => {
        if (!cancel) setProfile(next);
      })
      .catch((caught: unknown) => {
        if (!cancel) setError(caught);
      });
    getLeaderboard("all", null, null)
      .then((board) => {
        if (cancel) return;
        const row = findRow(board.rows, login);
        setRank(row ? { rank: row.rank, total: board.rows.length } : null);
      })
      .catch(() => {
        /* Rank is extra. The profile still renders without it. */
      });
    return () => {
      cancel = true;
    };
  }, [login]);

  async function onEndorse() {
    setPending(true);
    setError(null);
    try {
      const result = await toggleEndorse(login);
      setProfile((current) =>
        current
          ? {
              ...current,
              score: result.score,
              endorse: { count: result.count, endorsedByMe: result.endorsed },
              breakdown: { ...current.breakdown, endorsements: result.count },
            }
          : current,
      );
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  const name = profile ? personName(profile.contributor) : login;
  const caps = profile
    ? [
        profile.stats.starsCapped ? "stars" : null,
        profile.stats.mergedPrsCapped ? "merged prs" : null,
        profile.stats.commitsCapped ? "commits" : null,
      ].filter((item): item is string => Boolean(item))
    : [];
  const fetched = dayStamp(profile?.stats.fetchedAt ?? null);
  const me = viewer.state === "signedIn" ? viewer.me : null;
  const mine = sameLogin(me?.login, login);
  const canEndorse = Boolean(me?.verified) && !mine;

  return (
    <Frame current={null}>
      <div className="sheet-head">
        <h1 className="sheet-title">{name}</h1>
        {profile && name !== profile.contributor.login ? <p className="cite">{profile.contributor.login}</p> : null}
      </div>
      <div className="sheet-body">
        {!profile && !error ? (
          <p className="note" role="status" aria-busy="true">
            Loading the profile…
          </p>
        ) : null}
        {profile ? (
          <>
            <div className="callout" data-kind="ranked">
              {rank ? (
                <p className="standing">
                  <span className="cap">{mine ? "your rank" : "rank"}</span>
                  <span className="rank-big">#{rank.rank}</span>
                  <span>
                    of {rank.total} {rank.total === 1 ? "student" : "students"}, all time
                  </span>
                </p>
              ) : (
                <p>Rank is not available right now.</p>
              )}
              <a href={withBasePath("/")}>see the board</a>
            </div>
            <dl className="about">
              <div>
                <dt>faculty</dt>
                <dd>{orUnset(profile.faculty?.name)}</dd>
              </div>
              <div>
                <dt>program</dt>
                <dd>{orUnset(profile.programLabel ?? profile.program?.name)}</dd>
              </div>
            </dl>
            <h2 className="sub">score</h2>
            <ScoreBreakdown breakdown={profile.breakdown} score={profile.score} />
            <p className="cite">
              {fetched ? `GitHub numbers fetched ${fetched}.` : "GitHub numbers have not been fetched yet. They refresh once a night."}
            </p>
            {caps.length > 0 ? (
              <p className="note">{caps.join(", ")} hit a GitHub cap, so the count is short.</p>
            ) : null}
            <p className="actions">
              {canEndorse ? (
                <button
                  type="button"
                  className="textbtn cta endorse"
                  aria-pressed={profile.endorse.endorsedByMe}
                  disabled={pending}
                  onClick={() => void onEndorse()}
                >
                  <span className="verb">{profile.endorse.endorsedByMe ? "endorsed, undo" : "endorse"}</span>
                </button>
              ) : null}
              <ShareButton url={profile.share.url} />
              <a href={profile.contributor.githubUrl} target="_blank" rel="noopener noreferrer">
                github
              </a>
            </p>
            {viewer.state === "signedOut" || (me && !me.verified && !mine) ? (
              <p className="cite">Sign in and verify your @uwo.ca email to endorse.</p>
            ) : null}
          </>
        ) : null}
        <Notice error={error} />
      </div>
    </Frame>
  );
}
