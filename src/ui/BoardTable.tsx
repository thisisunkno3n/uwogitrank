"use client";

import { withBasePath } from "@/basePath";
import { Avatar } from "@/ui/Avatar";
import { sameLogin } from "@/ui/board";
import { formatNum, personName } from "@/ui/format";
import { COLUMN_HELP } from "@/ui/guide";
import { ShareButton } from "@/ui/ShareButton";
import type { LeaderboardRow } from "@/ui/types";

function endorseHint(canEndorse: boolean, mine: boolean): string {
  if (mine) return "You cannot endorse yourself.";
  if (!canEndorse) return "Sign in and verify your @uwo.ca email to endorse.";
  return COLUMN_HELP.endorse;
}

export function BoardTable({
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
  return (
    <table className="board">
      <caption className="sr">leaderboard</caption>
      <thead>
        <tr>
          <th scope="col" className="num" title={COLUMN_HELP.rank}>
            rank
          </th>
          <th scope="col" title={COLUMN_HELP.student}>
            student
          </th>
          <th scope="col" title={COLUMN_HELP.program}>
            program
          </th>
          <th scope="col" title={COLUMN_HELP.endorse}>
            endorsements
          </th>
          <th scope="col" className="num" title={COLUMN_HELP.elo}>
            elo
          </th>
          <th scope="col" className="num" title={COLUMN_HELP.score}>
            score
          </th>
          <th scope="col" title={COLUMN_HELP.share}>
            <span className="sr">share profile</span>
            <span aria-hidden="true">share</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const login = row.contributor.login;
          const pressed = row.endorse.endorsedByMe;
          const mine = sameLogin(login, myLogin);
          const name = personName(row.contributor);
          return (
            <tr key={login} className={mine ? "is-me" : undefined} aria-current={mine ? "true" : undefined}>
              <td className="num rank">
                <span className="sr">rank </span>
                <span>{row.rank}</span>
              </td>
              <td className="student">
                <span className="who">
                  <Avatar contributor={row.contributor} size={24} />
                  <span className="who-text">
                    <a className="clip" href={withBasePath(row.share.path)} title={`${name}, @${login}`}>
                      {name}
                    </a>
                    <span className="handle clip">@{login}</span>
                  </span>
                  {mine ? <span className="you">you</span> : null}
                </span>
              </td>
              <td className="program">
                <span className="clip" title={row.programLabel ?? row.program?.name ?? ""}>
                  {row.programLabel ?? row.program?.name ?? "not set"}
                </span>
              </td>
              <td className="endorse-cell">
                {canEndorse && !mine ? (
                  <button
                    type="button"
                    className="textbtn endorse"
                    aria-pressed={pressed}
                    aria-label={pressed ? `remove endorsement, ${row.endorse.count} total` : `endorse, ${row.endorse.count} total`}
                    title={endorseHint(canEndorse, mine)}
                    disabled={pendingLogin === login}
                    onClick={() => onEndorse(login)}
                  >
                    <span className="num">{row.endorse.count}</span>
                    <span className="verb">{pressed ? "endorsed" : "endorse"}</span>
                  </button>
                ) : (
                  <span className="endorse" title={endorseHint(canEndorse, mine)}>
                    <span className="num">{row.endorse.count}</span>
                    <span className="m-label">endorsements</span>
                  </span>
                )}
              </td>
              <td className="num elo">
                <span className="m-label">elo </span>
                <span>{formatNum(row.elo)}</span>
              </td>
              <td className="num score">
                <span>{formatNum(row.score)}</span>
                <span className="m-label"> pts</span>
              </td>
              <td className="share-cell">
                <ShareButton url={row.share.url} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
