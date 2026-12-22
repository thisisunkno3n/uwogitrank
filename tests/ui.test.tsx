import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BoardTable } from "@/ui/BoardTable";
import { Frame } from "@/ui/Frame";
import { formatNum } from "@/ui/format";
import { ProfileScreen } from "@/ui/ProfileScreen";
import { boardHref, leaderboardPath } from "@/ui/query";
import type { LeaderboardRow } from "@/ui/types";

const row: LeaderboardRow = {
  rank: 1,
  contributor: {
    login: "octocat",
    displayName: "Mona",
    avatarUrl: null,
    githubUrl: "https://github.com/octocat",
  },
  faculty: { slug: "science", name: "Science" },
  program: { slug: "computer-science", name: "Computer Science" },
  endorse: { count: 4, endorsedByMe: true },
  elo: 1280,
  score: 9885,
  share: { path: "/u/octocat", url: "https://felixjeong.com/lab/uwogitrank/u/octocat" },
  breakdown: {
    stars: 842,
    mergedPrs: 37,
    commits: 1204,
    endorsements: 4,
    elo: 1280,
    baselineOn: null,
    windowStart: null,
  },
};

describe("numbers and filters", () => {
  it("prints scores the way the api rounds them", () => {
    expect(formatNum(9885)).toBe("9885");
    expect(formatNum(1280.5)).toBe("1280.5");
    expect(formatNum(0.5)).toBe("0.5");
    expect(formatNum(1200)).toBe("1200");
    expect(formatNum(-10)).toBe("-10");
  });

  it("keeps period, faculty, and program on the leaderboard url", () => {
    expect(boardHref({ period: "all", faculty: "", program: "" })).toBe("/");
    expect(boardHref({ period: "7d", faculty: "science", program: "computer-science" })).toBe(
      "/?period=7d&faculty=science&program=computer-science",
    );
    expect(leaderboardPath("30d", "ivey", null)).toBe("/api/leaderboard?period=30d&faculty=ivey");
    expect(leaderboardPath(null, null, null)).toBe("/api/leaderboard");
  });
});

describe("screens", () => {
  it("renders the leaderboard columns", () => {
    const html = renderToStaticMarkup(
      <BoardTable rows={[row]} canEndorse pendingLogin={null} onEndorse={() => undefined} />,
    );
    for (const label of ["rank", "student", "program", "endorsements", "elo", "score", "share profile"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Mona");
    expect(html).toContain("Computer Science");
    expect(html).toContain("endorsed");
    expect(html).toContain(">1280<");
    expect(html).toContain(">9885<");
    expect(html).toContain('href="/lab/uwogitrank/u/octocat"');
    expect(html).toContain("https://felixjeong.com/lab/uwogitrank/u/octocat");
  });

  it("puts login in the nav and leaves battle off the screen", () => {
    const html = renderToStaticMarkup(
      <Frame current="board">
        <p>board</p>
      </Frame>,
    );
    expect(html).toContain('href="/lab/uwogitrank"');
    expect(html).toContain(">board<");
    expect(html).toContain('href="/lab/uwogitrank/signed-in"');
    expect(html).toContain(">me<");
    expect(html).toContain('href="/lab/uwogitrank/api/auth/github"');
    expect(html).toContain(">login<");
    expect(html).not.toContain("/battle");
    expect(html).not.toContain("sign out");
    expect(html).not.toContain("sign in");
  });

  it("renders a profile route from the login", () => {
    const html = renderToStaticMarkup(<ProfileScreen login="octocat" />);
    expect(html).toContain("octocat");
    expect(html).toContain("Loading the profile");
  });
});

describe("portfolio look", () => {
  it("loads satoshi for headings and body, and jetbrains mono for captions", () => {
    const css = readFileSync("src/app/gitrank.css", "utf8");
    expect(css).toContain("Satoshi");
    expect(css).not.toContain("Instrument Serif");
    expect(css).not.toContain("--serif");
    expect(css).not.toContain("Georgia");
    expect(css).toContain("JetBrains Mono");
    expect(css).toContain(".sheet-title");
    expect(css).toContain("font-family: var(--sans)");
    expect(css).toContain("#ffffff");
    expect(css).toContain("rgb(242, 172, 157)");
    expect(css).toContain("min(640px, calc(100% - 40px))");
    expect(css).toContain("image-rendering: pixelated");
    const board = readFileSync("src/ui/BoardScreen.tsx", "utf8");
    expect(board).toContain('src={withBasePath("/mustang.png")}');
    expect(board).toContain("western mustangs");
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain("https://api.fontshare.com/v2/css?f[]=satoshi@1&display=swap");
    expect(layout).not.toContain("Instrument+Serif");
    expect(layout).toContain("family=JetBrains+Mono:wght@400;500");
  });
});
