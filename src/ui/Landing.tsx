"use client";

import Link from "next/link";
import { withBasePath } from "@/basePath";
import { Footer } from "@/ui/Frame";
import { accountName } from "@/ui/format";
import { SIGN_IN_HREF } from "@/ui/guide";
import { ArrowIcon, GitHubIcon, TrophyIcon } from "@/ui/icons";
import { useWarmBoard } from "@/ui/publicData";
import { useViewer } from "@/ui/viewer";

const COLUMNS = 53;
const DAYS = 7;

/** Fixed noise, so the server and the browser draw the same field. */
function level(column: number, day: number): number {
  const wave = Math.sin(column * 12.9898 + day * 78.233) * 43758.5453;
  const noise = wave - Math.floor(wave);
  return noise > 0.93 ? 4 : noise > 0.82 ? 3 : noise > 0.62 ? 2 : noise > 0.34 ? 1 : 0;
}

/** A year of contribution squares: the ground the mustang runs on. Decoration, not data. */
function ContributionField() {
  return (
    <div className="field-art" aria-hidden="true">
      {Array.from({ length: COLUMNS }, (_, column) => (
        <span key={column} className="field-week" style={{ animationDelay: `${240 + column * 9}ms` }}>
          {Array.from({ length: DAYS }, (_, day) => (
            <i key={day} data-level={level(column, day)} />
          ))}
        </span>
      ))}
    </div>
  );
}

export function Landing() {
  const viewer = useViewer();
  useWarmBoard();
  return (
    <div className="landing">
      <main className="hero">
        <img className="hero-horse rise" src={withBasePath("/mustang.png")} width={144} height={56} alt="" />
        <ContributionField />
        <h1 className="hero-title rise" style={{ animationDelay: "80ms" }}>
          Western Git Rank
        </h1>
        <p className="hero-line rise" style={{ animationDelay: "150ms" }}>
          The GitHub leaderboard for Western students. Ranked by stars, merged PRs, and commits.
        </p>
        <div className="hero-ctas rise" style={{ animationDelay: "220ms" }}>
          <Link className="btn btn-primary btn-lg" href="/join">
            <GitHubIcon size={19} />
            Join the Leaderboard
            <ArrowIcon className="btn-arrow" />
          </Link>
          <Link className="btn btn-dark btn-lg" href="/leaderboard">
            <TrophyIcon size={19} />
            View Leaderboard
            <ArrowIcon className="btn-arrow" />
          </Link>
        </div>
        <p className="hero-account rise" style={{ animationDelay: "290ms" }}>
          {viewer.state === "signedIn" ? (
            <>
              Signed in as{" "}
              <Link href={viewer.me.onboarding?.completed ? "/signed-in" : "/join"}>{accountName(viewer.me)}</Link>
            </>
          ) : (
            <>
              Already joined? <a href={SIGN_IN_HREF}>Log in</a>
            </>
          )}
        </p>
      </main>
      <Footer />
    </div>
  );
}
