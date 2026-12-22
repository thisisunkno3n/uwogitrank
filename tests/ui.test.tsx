import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BoardTable } from "@/ui/BoardTable";
import { Frame } from "@/ui/Frame";
import { formatNum } from "@/ui/format";
import { Landing } from "@/ui/Landing";
import { ProfileCard, ProfileScreen } from "@/ui/ProfileScreen";
import { boardHref, leaderboardPath } from "@/ui/query";
import type { LeaderboardRow, PublicProfile } from "@/ui/types";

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
  stats: { stars: 842, mergedPrs: 37, commits: 1204, starsCapped: false, mergedPrsCapped: false, commitsCapped: false, fetchedAt: null },
};

describe("numbers and filters", () => {
  it("prints scores the way the api rounds them", () => {
    expect(formatNum(9885)).toBe("9,885");
    expect(formatNum(1280.5)).toBe("1,280.5");
    expect(formatNum(0.5)).toBe("0.5");
    expect(formatNum(1200)).toBe("1,200");
    expect(formatNum(-10)).toBe("-10");
  });

  it("keeps period, faculty, and program on the leaderboard url", () => {
    expect(boardHref({ period: "all", faculty: "", program: "" })).toBe("/leaderboard");
    expect(boardHref({ period: "7d", faculty: "science", program: "computer-science" })).toBe(
      "/leaderboard?period=7d&faculty=science&program=computer-science",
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
    for (const label of ["Rank", "Contributor", "Program", "Endorse", "ELO", "Score", "Share"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Mona");
    expect(html).toContain("Computer Science");
    expect(html).toContain("@octocat");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(">1280<");
    expect(html).toContain(">9,885<");
    expect(html).toContain('href="/lab/uwogitrank/u/octocat"');
    expect(html).toContain('aria-label="Copy link to Mona"');
  });

  it("shows the logo, both nav items, join and log in, and leaves battle off the screen", () => {
    const html = renderToStaticMarkup(
      <Frame current="leaderboard">
        <p>content</p>
      </Frame>,
    );
    expect(html).toContain('href="/lab/uwogitrank"');
    expect(html).toContain('src="/lab/uwogitrank/mustang.png"');
    expect(html).toContain('href="/lab/uwogitrank/leaderboard"');
    expect(html).toContain('href="/lab/uwogitrank/how-scores-work"');
    expect(html.match(/aria-current="page"/g)?.length).toBeGreaterThan(0);
    expect(html).toContain("Not affiliated with Western University");
    expect(html).not.toContain("/battle");
    expect(html).not.toContain("Log out");
  });

  it("offers joining and the leaderboard on the landing page", () => {
    const html = renderToStaticMarkup(<Landing />);
    expect(html).toMatch(/<h1[^>]*>Western Git Rank<\/h1>/);
    expect(html).toContain('src="/lab/uwogitrank/mustang.png"');
    expect(html).toMatch(/<a class="btn btn-primary[^>]*href="\/lab\/uwogitrank\/join">.*?Join the Leaderboard/);
    expect(html).toMatch(/<a class="btn btn-dark[^>]*href="\/lab\/uwogitrank\/leaderboard">.*?View Leaderboard/);
    expect(html).toContain('href="/lab/uwogitrank/how-scores-work"');
    expect(html).toContain("Not affiliated with Western University");
  });

  it("renders a profile route from the login", () => {
    const html = renderToStaticMarkup(<ProfileScreen login="octocat" />);
    expect(html).toContain("octocat");
    expect(html).toContain("Loading the profile");
  });
});

describe("profile card", () => {
  const profile: PublicProfile = {
    ...row,
    secondaryFaculty: { slug: "ivey", name: "Ivey Business School" },
    secondaryProgram: { slug: "hba", name: "HBA" },
    xUrl: "https://x.com/mona",
    linkedinUrl: null,
    websiteUrl: "https://mona.dev/",
    stats: {
      stars: 842,
      mergedPrs: 37,
      commits: 1204,
      starsCapped: false,
      mergedPrsCapped: false,
      commitsCapped: true,
      fetchedAt: null,
    },
  };
  const render = (mine: boolean) =>
    renderToStaticMarkup(
      <ProfileCard
        profile={profile}
        rank={{ rank: 1, total: 12 }}
        mine={mine}
        canEndorse
        pending={false}
        onEndorse={() => undefined}
      />,
    );

  it("shows both programs, the stats, and only the links the student added", () => {
    const html = render(false);
    for (const text of ["Mona", "@octocat", "Computer Science", "HBA", "Ivey Business School", "#1", "of 12 students", ">842<", ">1,204<"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="https://x.com/mona"');
    expect(html).toContain('aria-label="Mona on Website"');
    expect(html).not.toContain("LinkedIn");
    expect(html).toContain("Commits hit a GitHub cap");
    expect(html).not.toContain("Edit profile");
  });

  it("lets you edit your own profile", () => {
    expect(render(true)).toMatch(/href="\/lab\/uwogitrank\/signed-in">Edit profile/);
  });
});

describe("visual system", () => {
  const css = readFileSync("src/app/gitrank.css", "utf8");

  it("loads satoshi and jetbrains mono on a light ground with western purple", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain("https://api.fontshare.com/v2/css?f[]=satoshi@1&display=swap");
    expect(layout).toContain("family=JetBrains+Mono");
    expect(css).toContain("Satoshi");
    expect(css).toContain("JetBrains Mono");
    expect(css).toContain("#4f2683");
    expect(css).toContain("image-rendering: pixelated");
  });

  it("has visible focus, press feedback, and a reduced motion mode", () => {
    expect(css).toContain(":focus-visible");
    expect(css).toContain("scale(0.95)");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
