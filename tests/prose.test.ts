import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

const banned = ["\u2014", "\u2013", "\u2212"];

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    // next dev writes AGENTS.md. That generated file uses dashes this suite rejects.
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".local" || entry.name === "AGENTS.md") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(full)));
    else if (entry.name !== "package-lock.json" && /\.(md|ts|tsx|sql|json|example)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("prose", () => {
  it("does not use em dashes or en dashes", async () => {
    const root = process.cwd();
    const found: string[] = [];
    for (const file of await files(root)) {
      const text = await readFile(file, "utf8");
      for (const mark of banned) {
        if (text.includes(mark)) found.push(`${path.relative(root, file)} contains ${mark}`);
      }
    }
    expect(found).toEqual([]);
  });
});
