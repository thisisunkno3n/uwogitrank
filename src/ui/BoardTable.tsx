import { withBasePath } from "@/basePath";
import { Avatar } from "@/ui/Avatar";
import { sameLogin } from "@/ui/board";
import { EndorseButton } from "@/ui/EndorseButton";
import { formatNum, personName } from "@/ui/format";
import { COLUMN_HELP } from "@/ui/guide";
import { ProgramBadge } from "@/ui/ProgramBadge";
import { ShareButton } from "@/ui/ShareButton";
import type { LeaderboardRow } from "@/ui/types";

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
    <div className="card board-card">
      <table className="board">
        <caption className="sr">Leaderboard</caption>
        <thead>
          <tr>
            <th scope="col" title={COLUMN_HELP.rank}>
              Rank
            </th>
            <th scope="col" title={COLUMN_HELP.student}>
              Contributor
            </th>
            <th scope="col" title={COLUMN_HELP.program}>
              Program
            </th>
            <th scope="col" className="mid" title={COLUMN_HELP.endorse}>
              Endorse
            </th>
            <th scope="col" className="num" title={COLUMN_HELP.elo}>
              ELO
            </th>
            <th scope="col" className="num" title={COLUMN_HELP.score}>
              Score
            </th>
            <th scope="col" className="mid" title={COLUMN_HELP.share}>
              Share
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const login = row.contributor.login;
            const mine = sameLogin(login, myLogin);
            const name = personName(row.contributor);
            return (
              <tr key={login} className={mine ? "is-me" : undefined} aria-current={mine ? "true" : undefined}>
                <td className="rank">{row.rank}</td>
                <td className="student">
                  <span className="who">
                    <Avatar contributor={row.contributor} size={38} />
                    <span className="who-text">
                      <span className="who-name">
                        <a className="row-link" href={withBasePath(row.share.path)}>
                          {name}
                        </a>
                        {mine ? <span className="you">You</span> : null}
                      </span>
                      <span className="handle">@{login}</span>
                    </span>
                  </span>
                </td>
                <td className="program">
                  <ProgramBadge placement={row} />
                </td>
                <td className="endorse-cell mid">
                  <EndorseButton
                    count={row.endorse.count}
                    endorsed={row.endorse.endorsedByMe}
                    canEndorse={canEndorse}
                    mine={mine}
                    name={name}
                    pending={pendingLogin === login}
                    onEndorse={() => onEndorse(login)}
                  />
                </td>
                <td className="num elo">{row.elo}</td>
                <td className="num score">{formatNum(row.score)}</td>
                <td className="share-cell mid">
                  <ShareButton url={row.share.url} name={name} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
