import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { appBaseUrl, BASE_PATH, withBasePath } from "@/basePath";
import { readConfig } from "@/config";
import { boardHref } from "@/ui/query";

describe("base path", () => {
  it("is what next.config.ts and the Vercel cron use", async () => {
    expect(BASE_PATH).toBe("/lab/uwogitrank");
    expect(nextConfig.basePath).toBe(BASE_PATH);
    const vercel = JSON.parse(await readFile(path.join(process.cwd(), "vercel.json"), "utf8")) as {
      crons: { path: string }[];
    };
    for (const cron of vercel.crons) expect(cron.path.startsWith(`${BASE_PATH}/api/`)).toBe(true);
  });

  it("prefixes app-relative paths once", () => {
    expect(withBasePath("/")).toBe("/lab/uwogitrank");
    expect(withBasePath("/api/me")).toBe("/lab/uwogitrank/api/me");
    expect(withBasePath("/mustang.png")).toBe("/lab/uwogitrank/mustang.png");
    expect(withBasePath("/signed-in?error=email_taken")).toBe("/lab/uwogitrank/signed-in?error=email_taken");
    expect(withBasePath("/?period=7d")).toBe("/lab/uwogitrank?period=7d");
    expect(withBasePath(boardHref({ period: "30d", faculty: "science", program: "" }))).toBe(
      "/lab/uwogitrank/leaderboard?period=30d&faculty=science",
    );
    expect(withBasePath("/lab/uwogitrank")).toBe("/lab/uwogitrank");
    expect(withBasePath("/lab/uwogitrank/u/octocat")).toBe("/lab/uwogitrank/u/octocat");
    expect(withBasePath("/lab/uwogitrank?period=7d")).toBe("/lab/uwogitrank?period=7d");
  });

  it("leaves other URLs alone", () => {
    expect(withBasePath("/lab/uwogitrankish")).toBe("/lab/uwogitrank/lab/uwogitrankish");
    expect(withBasePath("https://github.com/octocat")).toBe("https://github.com/octocat");
    expect(withBasePath("//cdn.example/x.png")).toBe("//cdn.example/x.png");
    expect(withBasePath("u/octocat")).toBe("u/octocat");
  });

  it("keeps router hrefs unprefixed so Next.js adds the base path itself", () => {
    expect(boardHref({ period: "all", faculty: "", program: "" })).toBe("/leaderboard");
    expect(boardHref({ period: "7d", faculty: "", program: "" })).toBe("/leaderboard?period=7d");
  });

  it("sends old filtered links from / to the leaderboard", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    expect(redirects.map((rule) => [rule.source, rule.has?.[0]?.key, rule.destination, rule.permanent])).toEqual([
      ["/", "period", "/leaderboard", false],
      ["/", "faculty", "/leaderboard", false],
      ["/", "program", "/leaderboard", false],
    ]);
  });

  it("leaves the prefix to Link, and never leaves a root-relative URL without one elsewhere in the UI", async () => {
    const dir = path.join(process.cwd(), "src/ui");
    for (const name of await readdir(dir)) {
      const source = await readFile(path.join(dir, name), "utf8");
      const plain = source.replace(/<Link\b[^>]*?href=(?:"[^"]*"|\{[^\n]*\})/g, "");
      expect(plain, name).not.toMatch(/(?:href|src)=(?:"\/|\{"\/|\{`\/)/);
      expect(source, name).not.toMatch(/<Link\b[^>]*?withBasePath/);
      expect(source, name).not.toMatch(/fetch\((?:"|`)\//);
      expect(source, name).not.toMatch(/location\.(?:assign|replace)\((?:"|`)\/|location\.href = (?:"|`)\//);
    }
  });

  it("opens every page through Link, so a page switch never reloads the document", async () => {
    const dir = path.join(process.cwd(), "src/ui");
    for (const name of (await readdir(dir)).filter((item) => item.endsWith(".tsx"))) {
      const source = await readFile(path.join(dir, name), "utf8");
      const anchors = source.match(/<a\b[^>]*?href=\{withBasePath\([^\n]*/g) ?? [];
      // Filter pills and Join steps are the exceptions: they change the current page in place.
      const allowed = anchors.filter((anchor) => anchor.includes("key="));
      expect(anchors, name).toEqual(allowed);
      expect(source, name).not.toContain("window.location.replace");
    }
  });

  it("adds the base path to a bare origin and keeps a full app URL", () => {
    expect(appBaseUrl("https://uwogitrank.vercel.app")).toBe("https://uwogitrank.vercel.app/lab/uwogitrank");
    expect(appBaseUrl("https://uwogitrank.vercel.app/")).toBe("https://uwogitrank.vercel.app/lab/uwogitrank");
    expect(appBaseUrl("https://felixjeong.com/lab/uwogitrank/")).toBe("https://felixjeong.com/lab/uwogitrank");
    expect(appBaseUrl("http://localhost:3000/lab/uwogitrank")).toBe("http://localhost:3000/lab/uwogitrank");
    expect(appBaseUrl("not a url/")).toBe("not a url");
  });
});

describe("config under the base path", () => {
  it("defaults every URL and the cookie path to the base path", () => {
    const config = readConfig({});
    expect(config.appUrl).toBe("http://localhost:3000/lab/uwogitrank");
    expect(config.publicAppUrl).toBe("https://felixjeong.com/lab/uwogitrank");
    expect(config.cookiePath).toBe("/lab/uwogitrank");
  });

  it("accepts APP_URL as an origin or with the base path", () => {
    expect(readConfig({ APP_URL: "https://felixjeong.com" }).appUrl).toBe("https://felixjeong.com/lab/uwogitrank");
    expect(readConfig({ APP_URL: "https://felixjeong.com/lab/uwogitrank/" }).appUrl).toBe("https://felixjeong.com/lab/uwogitrank");
    expect(readConfig({ PUBLIC_APP_URL: "https://uwogitrank.vercel.app" }).publicAppUrl).toBe(
      "https://uwogitrank.vercel.app/lab/uwogitrank",
    );
  });

  it("keeps a valid COOKIE_PATH override and rejects an unsafe one", () => {
    expect(readConfig({ COOKIE_PATH: "/" }).cookiePath).toBe("/");
    expect(readConfig({ COOKIE_PATH: "/lab/uwogitrank; Domain=evil" }).cookiePath).toBe("/lab/uwogitrank");
    expect(readConfig({ COOKIE_PATH: "lab" }).cookiePath).toBe("/lab/uwogitrank");
  });
});
