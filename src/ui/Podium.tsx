"use client";

import { withBasePath } from "@/basePath";
import { Avatar } from "@/ui/Avatar";
import { sameLogin } from "@/ui/board";
import { formatNum, personName } from "@/ui/format";
import { ShareButton } from "@/ui/ShareButton";
import type { LeaderboardRow } from "@/ui/types";

export function Podium({
  rows,
  myLogin = null,
  canEndorse = false,
  pendingLogin,
  onEndorse,
}: {
  rows: LeaderboardRow[];
  myLogin?: string | null;
  canEndorse?: boolean;
  pendingLogin: string | null;
  onEndorse: (login: string) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <ol className="podium" aria-label="top three" data-count={rows.length}>
      {rows.map((row, index) => {
        const login = row.contributor.login;
        const mine = sameLogin(login, myLogin);
        const pressed = row.endorse.endorsedByMe;
        const place = index + 1;
        return (
          <li key={login} className="spot" data-place={place} aria-current={mine ? "true" : undefined}>
            <a className="spot-who" href={withBasePath(row.share.path)}>
              <Avatar contributor={row.contributor} size={place === 1 ? 56 : 44} />
              <span className="spot-name">{personName(row.contributor)}</span>
            </a>
            <span className="spot-handle">
              @{login}
              {mine ? <span className="you">you</span> : null}
            </span>
            <span className="spot-score">
              <span className="num">{formatNum(row.score)}</span> pts
            </span>
            <span className="spot-acts">
              {canEndorse && !mine ? (
                <button
                  type="button"
                  className="textbtn endorse"
                  aria-pressed={pressed}
                  aria-label={pressed ? `remove endorsement, ${row.endorse.count} total` : `endorse, ${row.endorse.count} total`}
                  disabled={pendingLogin === login}
                  onClick={() => onEndorse(login)}
                >
                  <span className="num">{row.endorse.count}</span>
                  <span className="verb">{pressed ? "endorsed" : "endorse"}</span>
                </button>
              ) : (
                <span className="endorse" title={mine ? "You cannot endorse yourself." : "Endorsements from verified students."}>
                  <span className="num">{row.endorse.count}</span>
                  <span className="verb">{row.endorse.count === 1 ? "endorsement" : "endorsements"}</span>
                </span>
              )}
              <ShareButton url={row.share.url} />
            </span>
            <span className="plinth" aria-hidden="true">
              {place}
            </span>
            <span className="sr">rank {place}</span>
          </li>
        );
      })}
    </ol>
  );
}
