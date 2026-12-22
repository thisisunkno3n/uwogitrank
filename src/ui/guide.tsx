import { withBasePath } from "@/basePath";
import type { EmptyKind, Standing } from "@/ui/board";
import { formatNum } from "@/ui/format";
import { scoreLines, type ScoreLine } from "@/ui/scoring";
import type { ScoreBreakdown as Breakdown } from "@/ui/types";

export const SIGN_IN_HREF = withBasePath("/api/auth/github");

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
  rank: "Position on this board. Ties go to the higher elo, then the GitHub handle.",
  student: "Verified Western student. Open a name for the full profile.",
  program: "Faculty program the student picked.",
  score: "Total points. Open how scores work for the formula.",
  endorse: "Endorsements from other verified students. Each one is worth 3 points.",
  elo: "Head to head rating. Everyone starts at 1200.",
  share: "Copy a link to the profile.",
} as const;

export function SignInLink({ children = "sign in with github" }: { children?: string }) {
  return (
    <a className="cta" href={SIGN_IN_HREF}>
      {children}
    </a>
  );
}

export function StandingCallout({ standing }: { standing: Standing | null }) {
  if (!standing || standing.kind === "loading") return null;
  if (standing.kind === "signedOut") {
    return (
      <div className="callout" data-kind="signed-out">
        <p>Get on the board: sign in with GitHub, then verify your @uwo.ca email.</p>
        <SignInLink />
      </div>
    );
  }
  if (standing.kind === "unverified") {
    return (
      <div className="callout" data-kind="unverified">
        <p>
          Signed in as {standing.login}. Verify your @uwo.ca email to appear on the board.
        </p>
        <a className="cta" href={withBasePath("/signed-in")}>
          verify on me
        </a>
      </div>
    );
  }
  if (standing.kind === "outside") {
    return (
      <div className="callout" data-kind="outside">
        <p>{standing.filtered ? "You are not in this view." : "You do not appear on this board yet."}</p>
        {standing.filtered ? <a href={withBasePath("/")}>show everyone</a> : <a href={withBasePath("/signed-in")}>check me</a>}
      </div>
    );
  }
  return (
    <div className="callout" data-kind="ranked">
      <p className="standing">
        <span className="cap">your rank</span>
        <span className="rank-big">#{standing.rank}</span>
        <span>
          of {standing.total} {standing.total === 1 ? "student" : "students"}, score {formatNum(standing.score)}
        </span>
      </p>
      <a href={withBasePath("/signed-in")}>see your breakdown</a>
    </div>
  );
}

export function ScoreGuide({ open = false }: { open?: boolean }) {
  return (
    <details className="guide" open={open}>
      <summary>how scores work</summary>
      <p>Every point comes from public GitHub work and other students. The score adds these up:</p>
      <dl className="rules">
        {scoreLines(ZERO).map((line) => (
          <div key={line.id}>
            <dt>{line.label}</dt>
            <dd>
              <span className="num">{line.rule}</span> {line.explain}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        7 days, 30 days, and 1 year count only new stars, merged PRs, and commits since a nightly snapshot.
        Endorsements and elo count in full in every period. GitHub numbers refresh once a night.
      </p>
    </details>
  );
}

export function EmptyState({ kind, query }: { kind: EmptyKind; query: string }) {
  if (kind === "none") return null;
  if (kind === "search") {
    return (
      <p className="note empty" role="status">
        No student matches &ldquo;{query.trim()}&rdquo;.
      </p>
    );
  }
  if (kind === "filters") {
    return (
      <p className="note empty" role="status">
        No students match these filters. <a href={withBasePath("/")}>show everyone</a>
      </p>
    );
  }
  return (
    <p className="note empty" role="status">
      Nobody is on the board yet. Verified Western students show up here as soon as they join. Their GitHub
      numbers fill in after the nightly refresh.
    </p>
  );
}

export function ScoreBreakdown({ breakdown, score }: { breakdown: Breakdown; score: number }) {
  const lines: ScoreLine[] = scoreLines(breakdown);
  return (
    <table className="breakdown">
      <caption className="sr">score breakdown</caption>
      <thead>
        <tr>
          <th scope="col">part</th>
          <th scope="col" className="num">
            count
          </th>
          <th scope="col" className="rule">
            rule
          </th>
          <th scope="col" className="num">
            points
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <th scope="row">
              <span className="part">{line.label}</span>
              <span className="why">{line.explain}</span>
            </th>
            <td className="num">{formatNum(line.count)}</td>
            <td className="num rule">{line.rule}</td>
            <td className="num">{formatNum(line.points)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">score</th>
          <td />
          <td className="rule" />
          <td className="num total">{formatNum(score)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
