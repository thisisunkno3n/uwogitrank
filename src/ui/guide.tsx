import type { ReactNode } from "react";
import { withBasePath } from "@/basePath";
import type { EmptyKind, Standing } from "@/ui/board";
import { formatNum, plural } from "@/ui/format";
import { ArrowIcon, CommitIcon, HeartIcon, MergeIcon, StarIcon, SwordsIcon } from "@/ui/icons";
import { scoreLines, type ScoreLine } from "@/ui/scoring";
import type { ScoreBreakdown as Breakdown } from "@/ui/types";

export const SIGN_IN_HREF = withBasePath("/api/auth/github");
export const CONNECT_HREF = withBasePath("/api/auth/github?next=/join");

const ZERO: Breakdown = {
  stars: 0,
  mergedPrs: 0,
  commits: 0,
  endorsements: 0,
  elo: 1200,
  baselineOn: null,
  windowStart: null,
};

export const COLUMN_HELP = {
  rank: "Position on this board. Ties go to the higher ELO, then the GitHub handle.",
  student: "Verified Western student. Open a row for the full profile.",
  program: "The program the student picked.",
  score: "Total points. See How scores work for the formula.",
  endorse: "Endorsements from other verified students. Each one is worth 3 points.",
  elo: "Head to head rating. Everyone starts at 1200.",
  share: "Copy a link to the profile.",
} as const;

export const SCORE_ICONS: Record<ScoreLine["id"], (props: { size?: number }) => ReactNode> = {
  stars: StarIcon,
  mergedPrs: MergeIcon,
  commits: CommitIcon,
  endorsements: HeartIcon,
  elo: SwordsIcon,
};

export function StandingCallout({ standing }: { standing: Standing | null }) {
  if (!standing || standing.kind === "loading" || standing.kind === "signedOut") return null;
  if (standing.kind === "unverified") {
    return (
      <div className="callout" data-kind="unverified">
        <p>Finish joining to appear on the leaderboard.</p>
        <a className="btn btn-primary btn-sm" href={withBasePath("/join")}>
          Finish setup
        </a>
      </div>
    );
  }
  if (standing.kind === "outside") {
    return (
      <div className="callout" data-kind="outside">
        <p>{standing.filtered ? "You are not in this view." : "You do not appear on this board yet."}</p>
        <a className="btn btn-ghost btn-sm" href={withBasePath(standing.filtered ? "/leaderboard" : "/signed-in")}>
          {standing.filtered ? "Show everyone" : "Check your account"}
        </a>
      </div>
    );
  }
  return (
    <div className="callout" data-kind="ranked">
      <p className="standing">
        <span className="rank-big">#{standing.rank}</span>
        <span>
          Your rank of {plural(standing.total, "student")}, with {formatNum(standing.score)} points
        </span>
      </p>
      <a className="btn btn-ghost btn-sm" href={withBasePath(`/u/${standing.login}`)}>
        See your breakdown
        <ArrowIcon size={16} className="btn-arrow" />
      </a>
    </div>
  );
}

export function ScoreGuide() {
  return (
    <>
      <ul className="rules">
        {scoreLines(ZERO).map((line) => {
          const Icon = SCORE_ICONS[line.id];
          return (
            <li key={line.id} className="rule-row">
              <span className="rule-icon">
                <Icon size={20} />
              </span>
              <span>
                <strong>{line.label}</strong>
                <span className="rule-why">{line.explain}</span>
              </span>
              <span className="rule-math">{line.rule}</span>
            </li>
          );
        })}
      </ul>
      <div className="prose">
        <h2>Time periods</h2>
        <p>
          7 days, 30 days, and 1 year count only new stars, merged PRs, and commits since a nightly snapshot.
          Endorsements and ELO count in full in every period.
        </p>
        <h2>When scores update</h2>
        <p>GitHub numbers refresh once a night. Endorsements count as soon as someone gives one.</p>
        <h2>Who is ranked</h2>
        <p>Only students who finished joining: a verified @uwo.ca email, a program, and the last step. Private repositories never count.</p>
      </div>
    </>
  );
}

export function EmptyState({ kind, query }: { kind: EmptyKind; query: string }) {
  if (kind === "none") return null;
  if (kind === "search") {
    return (
      <div className="card empty" role="status">
        <h2>No student matches &ldquo;{query.trim()}&rdquo;.</h2>
        <p>Search by name, alias, or GitHub handle.</p>
      </div>
    );
  }
  if (kind === "filters") {
    return (
      <div className="card empty" role="status">
        <h2>No students match these filters.</h2>
        <a className="btn btn-ghost btn-sm" href={withBasePath("/leaderboard")}>
          Show everyone
        </a>
      </div>
    );
  }
  return (
    <div className="card empty" role="status">
      <h2>Nobody is on the board yet.</h2>
      <p>Students show up here after they finish joining. GitHub numbers fill in after that, or on the nightly refresh.</p>
      <a className="btn btn-primary btn-sm" href={withBasePath("/join")}>
        Be the first
      </a>
    </div>
  );
}

export function ScoreBreakdown({ breakdown, score }: { breakdown: Breakdown; score: number }) {
  return (
    <table className="breakdown">
      <caption className="sr">Score breakdown</caption>
      <thead>
        <tr>
          <th scope="col">Part</th>
          <th scope="col" className="num">
            Count
          </th>
          <th scope="col" className="num rule">
            Rule
          </th>
          <th scope="col" className="num">
            Points
          </th>
        </tr>
      </thead>
      <tbody>
        {scoreLines(breakdown).map((line) => (
          <tr key={line.id}>
            <th scope="row">{line.label}</th>
            <td className="num">{line.id === "elo" ? line.count : formatNum(line.count)}</td>
            <td className="num rule">{line.rule}</td>
            <td className="num">{formatNum(line.points)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Score</th>
          <td />
          <td className="rule" />
          <td className="num">{formatNum(score)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
