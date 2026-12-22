import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rankScore } from "@/domain/score";
import { joinSteps, JoinSteps } from "@/ui/AccountScreen";
import { emptyKind, filterRows, findRow, hasFilters, splitPodium, standing, type Viewer } from "@/ui/board";
import { BoardTitle, countLine } from "@/ui/BoardScreen";
import { BoardTable } from "@/ui/BoardTable";
import { EmptyState, ScoreBreakdown, ScoreGuide, StandingCallout } from "@/ui/guide";
import { Podium } from "@/ui/Podium";
import { scoreLines, scoreTotal } from "@/ui/scoring";
import type { LeaderboardRow, MyAccount } from "@/ui/types";

function makeRow(rank: number, login: string, displayName: string | null, score: number): LeaderboardRow {
  return {
    rank,
    contributor: { login, displayName, avatarUrl: null, githubUrl: `https://github.com/${login}` },
    faculty: { slug: "science", name: "Science" },
    program: { slug: "computer-science", name: "Computer Science" },
    endorse: { count: 2, endorsedByMe: false },
    elo: 1200,
    score,
    share: { path: `/u/${login}`, url: `https://felixjeong.com/lab/uwogitrank/u/${login}` },
    breakdown: { stars: 0, mergedPrs: 0, commits: 0, endorsements: 2, elo: 1200, baselineOn: null, windowStart: null },
  };
}

const rows = [makeRow(1, "octocat", "Mona Lisa", 900), makeRow(2, "hubot", null, 400), makeRow(3, "Alexchen", "Alex Chen", 120)];

function account(overrides: Partial<MyAccount> = {}): MyAccount {
  return {
    login: "alexchen",
    displayName: "Alex Chen",
    githubUrl: "https://github.com/alexchen",
    verified: true,
    email: "achen@uwo.ca",
    faculty: "Science",
    facultySlug: "science",
    program: "Computer Science",
    programSlug: "computer-science",
    elo: 1200,
    score: 120,
    refreshError: null,
    ...overrides,
  };
}

const signedIn = (me: MyAccount): Viewer => ({ state: "signedIn", me });

describe("score explainer", () => {
  it("splits a score into the same parts and weights the server uses", () => {
    const breakdown = { stars: 842, mergedPrs: 37, commits: 1204, endorsements: 12, elo: 1280, baselineOn: null, windowStart: null };
    const lines = scoreLines(breakdown);
    expect(lines.map((line) => [line.label, line.points])).toEqual([
      ["stars", 8420],
      ["merged prs", 185],
      ["commits", 1204],
      ["endorsements", 36],
      ["elo", 40],
    ]);
    expect(scoreTotal(lines)).toBe(9885);
    expect(scoreTotal(lines)).toBe(rankScore(breakdown));
  });

  it("renders the breakdown with a total that matches the api score", () => {
    const html = renderToStaticMarkup(
      <ScoreBreakdown
        breakdown={{ stars: 3, mergedPrs: 2, commits: 10, endorsements: 1, elo: 1200, baselineOn: null, windowStart: null }}
        score={53}
      />,
    );
    for (const text of ["stars", "merged prs", "commits", "endorsements", "elo", ">30<", ">10<", ">53<", "× 10", "× 5"]) {
      expect(html).toContain(text);
    }
  });

  it("explains the formula and the periods in how scores work", () => {
    const html = renderToStaticMarkup(<ScoreGuide />);
    expect(html).toContain("how scores work");
    expect(html).toContain("× 10");
    expect(html).toContain("× 3");
    expect(html).toContain("(elo - 1200) × 0.5");
    expect(html).toContain("nightly snapshot");
  });
});

describe("finding students", () => {
  it("matches a handle or a display name, ignoring case and a leading @", () => {
    expect(filterRows(rows, "").length).toBe(3);
    expect(filterRows(rows, "HUBOT").map((row) => row.contributor.login)).toEqual(["hubot"]);
    expect(filterRows(rows, "@octo").map((row) => row.contributor.login)).toEqual(["octocat"]);
    expect(filterRows(rows, "lisa").map((row) => row.contributor.login)).toEqual(["octocat"]);
    expect(filterRows(rows, "nobody")).toEqual([]);
  });

  it("finds the signed in row without caring about case", () => {
    expect(findRow(rows, "alexchen")?.rank).toBe(3);
    expect(findRow(rows, null)).toBeNull();
  });

  it("says how many students are shown", () => {
    expect(countLine(3, 3, "", "all time")).toBe("3 students, all time");
    expect(countLine(1, 3, "hub", "7 days")).toBe("1 of 3 students match, 7 days");
    expect(countLine(1, 1, "", "all time")).toBe("1 student, all time");
  });
});

describe("your standing", () => {
  it("asks signed out visitors to sign in with github", () => {
    const result = standing({ state: "signedOut" }, rows, false);
    expect(result).toEqual({ kind: "signedOut" });
    const html = renderToStaticMarkup(<StandingCallout standing={result} />);
    expect(html).toContain('href="/lab/uwogitrank/api/auth/github"');
    expect(html).toContain("sign in with github");
    expect(html).toContain("@uwo.ca");
  });

  it("sends unverified students to the me page", () => {
    const result = standing(signedIn(account({ verified: false })), rows, false);
    expect(result).toEqual({ kind: "unverified", login: "alexchen" });
    const html = renderToStaticMarkup(<StandingCallout standing={result} />);
    expect(html).toContain('href="/lab/uwogitrank/signed-in"');
    expect(html).toContain("Verify your @uwo.ca email");
  });

  it("shows the rank and size of the current view", () => {
    const result = standing(signedIn(account()), rows, false);
    expect(result).toEqual({ kind: "ranked", login: "alexchen", rank: 3, total: 3, score: 120 });
    const html = renderToStaticMarkup(<StandingCallout standing={result} />);
    expect(html).toContain("your rank");
    expect(html).toContain('<span class="rank-big">#3</span>');
    expect(html).toContain("of 3 students, score 120");
  });

  it("explains when filters hide you", () => {
    const result = standing(signedIn(account()), rows.slice(0, 2), true);
    expect(result).toEqual({ kind: "outside", login: "alexchen", filtered: true });
    expect(renderToStaticMarkup(<StandingCallout standing={result} />)).toContain("You are not in this view.");
  });

  it("waits quietly while the account or board is loading", () => {
    expect(standing({ state: "loading" }, rows, false)).toEqual({ kind: "loading" });
    expect(standing(signedIn(account()), null, false)).toEqual({ kind: "loading" });
    expect(standing({ state: "unknown" }, rows, false)).toBeNull();
    expect(renderToStaticMarkup(<StandingCallout standing={{ kind: "loading" }} />)).toBe("");
  });
});

describe("board table", () => {
  it("highlights your row and labels it", () => {
    const html = renderToStaticMarkup(
      <BoardTable rows={rows} myLogin="alexchen" canEndorse pendingLogin={null} onEndorse={() => undefined} />,
    );
    expect(html.match(/class="is-me"/g)?.length).toBe(1);
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('<span class="you">you</span>');
    expect(html.match(/aria-pressed/g)?.length).toBe(2);
    expect(html).toContain("You cannot endorse yourself.");
  });

  it("shows endorsement counts without buttons when you cannot endorse", () => {
    const html = renderToStaticMarkup(<BoardTable rows={rows} pendingLogin={null} onEndorse={() => undefined} />);
    expect(html).not.toContain("aria-pressed");
    expect(html).toContain("Sign in and verify your @uwo.ca email to endorse.");
  });

  it("explains every column in a tooltip", () => {
    const html = renderToStaticMarkup(<BoardTable rows={rows} pendingLogin={null} onEndorse={() => undefined} />);
    expect(html).toContain('title="Position on this board.');
    expect(html).toContain('title="Total points.');
    expect(html).toContain('title="Head to head rating.');
  });
});

describe("empty states", () => {
  it("picks the right message", () => {
    expect(hasFilters({ period: "all", faculty: "", program: "" })).toBe(false);
    expect(hasFilters({ period: "7d", faculty: "", program: "" })).toBe(true);
    expect(emptyKind({ rows: 0, shown: 0, filtered: false, query: "" })).toBe("board");
    expect(emptyKind({ rows: 0, shown: 0, filtered: true, query: "" })).toBe("filters");
    expect(emptyKind({ rows: 4, shown: 0, filtered: false, query: "zz" })).toBe("search");
    expect(emptyKind({ rows: 4, shown: 4, filtered: false, query: "" })).toBe("none");
  });

  it("says plainly that nobody is on the board, without inventing rows", () => {
    const html = renderToStaticMarkup(<EmptyState kind="board" query="" />);
    expect(html).toContain("Nobody is on the board yet.");
    expect(html).toContain("nightly refresh");
    expect(html).not.toContain("<tr");
    expect(renderToStaticMarkup(<EmptyState kind="filters" query="" />)).toContain("show everyone");
    expect(renderToStaticMarkup(<EmptyState kind="search" query=" zz " />)).toContain("No student matches \u201czz\u201d.");
    expect(renderToStaticMarkup(<EmptyState kind="none" query="" />)).toBe("");
  });
});

describe("me page steps", () => {
  it("lists the three steps to join, all open when signed out", () => {
    const steps = joinSteps(null);
    expect(steps.map((step) => [step.id, step.done])).toEqual([
      ["github", false],
      ["email", false],
      ["program", false],
    ]);
    const html = renderToStaticMarkup(<JoinSteps steps={steps} />);
    expect(html).toContain("sign in with github");
    expect(html).toContain("verify your @uwo.ca email");
  });

  it("marks finished steps for a verified student", () => {
    expect(joinSteps(account()).every((step) => step.done)).toBe(true);
    expect(joinSteps(account({ verified: false, facultySlug: null, programSlug: null })).map((step) => step.done)).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("podium", () => {
  const five = [...rows, makeRow(4, "torvalds", "Linus Torvalds", 80), makeRow(5, "defunkt", null, 40)];

  it("puts the top three on the podium and starts the list at rank 4", () => {
    const { podium, rest } = splitPodium(five, "");
    expect(podium.map((row) => row.rank)).toEqual([1, 2, 3]);
    expect(rest.map((row) => row.rank)).toEqual([4, 5]);
    expect(splitPodium(rows.slice(0, 2), "")).toEqual({ podium: rows.slice(0, 2), rest: [] });
  });

  it("drops the podium while searching so every match is in the list", () => {
    const { podium, rest } = splitPodium(five, "@HUBOT");
    expect(podium).toEqual([]);
    expect(rest.map((row) => row.contributor.login)).toEqual(["hubot"]);
  });

  it("shows name, handle, points and a profile link, and marks you", () => {
    const html = renderToStaticMarkup(
      <Podium rows={rows} myLogin="alexchen" canEndorse pendingLogin={null} onEndorse={() => undefined} />,
    );
    expect(html).toContain('aria-label="top three"');
    expect(html.match(/data-place="\d"/g)).toEqual(['data-place="1"', 'data-place="2"', 'data-place="3"']);
    expect(html).toContain('href="/lab/uwogitrank/u/octocat"');
    expect(html).toContain("@octocat");
    expect(html).toContain(">900</span> pts");
    expect(html.match(/aria-current="true"/g)?.length).toBe(1);
    expect(html.match(/aria-pressed/g)?.length).toBe(2);
    expect(renderToStaticMarkup(<Podium rows={[]} pendingLogin={null} onEndorse={() => undefined} />)).toBe("");
  });

  it("draws the podium 2 1 3", () => {
    const css = readFileSync("src/app/gitrank.css", "utf8");
    expect(css).toContain('.spot[data-place="1"] { grid-column: 2; grid-row: 1; }');
    expect(css).toContain('.spot[data-place="2"] { grid-column: 1; grid-row: 1; }');
    expect(css).toContain('.spot[data-place="3"] { grid-column: 3; grid-row: 1; }');
  });

  it("shows a handle under every name in the list", () => {
    const html = renderToStaticMarkup(<BoardTable rows={rows} pendingLogin={null} onEndorse={() => undefined} />);
    expect(html).toContain('<span class="handle clip">@hubot</span>');
    expect(html).toContain('<span class="handle clip">@octocat</span>');
  });
});

describe("board heading", () => {
  it("keeps the horse beside the Western Git Rank heading with a one line explainer", () => {
    const html = renderToStaticMarkup(<BoardTitle />);
    expect(html).toContain('<h1 class="sheet-title">Western Git Rank</h1>');
    expect(html).not.toContain(">board</h1>");
    expect(html).toContain('src="/lab/uwogitrank/mustang.png"');
    expect(html).toContain("Western student GitHub rankings, scored by stars, merged PRs, commits, endorsements, and elo.");
    const css = readFileSync("src/app/gitrank.css", "utf8");
    expect(css).toMatch(/\.title-row \.sheet-title \{\s*line-height: normal;\s*position: relative;\s*top: 0\.5px;/);
    expect(css).toMatch(/\.mustang \{[^}]*width: 288px;[^}]*height: 112px;/);
    expect(css).toMatch(/\.mustang \{ width: 144px; height: 56px; \}/);
  });
});
