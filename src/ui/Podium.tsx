import { withBasePath } from "@/basePath";
import { Avatar } from "@/ui/Avatar";
import { sameLogin } from "@/ui/board";
import { EndorseButton } from "@/ui/EndorseButton";
import { formatNum, personName } from "@/ui/format";
import { ProgramBadge } from "@/ui/ProgramBadge";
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
    <ol className="podium" aria-label="Top three">
      {rows.map((row, index) => {
        const login = row.contributor.login;
        const mine = sameLogin(login, myLogin);
        const place = index + 1;
        const name = personName(row.contributor);
        return (
          <li key={login} className="spot" data-place={place} aria-current={mine ? "true" : undefined}>
            <span className="sr">Rank {place}</span>
            <a className="spot-who" href={withBasePath(row.share.path)}>
              <span className="ring">
                <Avatar contributor={row.contributor} size={place === 1 ? 84 : 66} />
              </span>
              <span className="spot-name">{name}</span>
            </a>
            <span className="spot-handle">
              @{login}
              {mine ? <span className="you">You</span> : null}
            </span>
            <span className="spot-score">
              {formatNum(row.score)} <span>pts</span>
            </span>
            <span className="spot-badge">
              <ProgramBadge placement={row} shorten />
            </span>
            <span className="spot-acts">
              <EndorseButton
                count={row.endorse.count}
                endorsed={row.endorse.endorsedByMe}
                canEndorse={canEndorse}
                mine={mine}
                name={name}
                pending={pendingLogin === login}
                onEndorse={() => onEndorse(login)}
              />
              <ShareButton url={row.share.url} name={name} />
            </span>
            <span className="plinth" aria-hidden="true">
              {place}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
