import {
  dualDegreeLabel,
  listDualDegrees,
  listFacultiesWithAliases,
  programIdFor,
  resolveFaculty,
  resolveProgram,
  type FacultyInfo,
  type ProgramInfo,
} from "@/domain/faculties";

export interface ProgramSearchMatch {
  id: string;
  label: string;
  facultySlug: string;
  facultyName: string;
  programSlug: string;
  programName: string;
  secondaryFacultySlug?: string;
  secondaryFacultyName?: string;
  secondaryProgramSlug?: string;
  secondaryProgramName?: string;
  isDualDegree: boolean;
}

interface CatalogEntry {
  match: ProgramSearchMatch;
  keys: string[];
}

const SEARCH_LIMIT = 8;

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9+/\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compact(input: string): string {
  return normalizeSearchText(input).replace(/[+/\s]+/g, "");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let last = i - 1;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, last + cost);
      last = current;
    }
  }
  return prev[b.length]!;
}

function typoBudget(token: string): number {
  return token.length <= 4 ? 1 : 2;
}

function wordsOf(value: string): string[] {
  return normalizeSearchText(value)
    .split(/[+/\s]+/)
    .filter(Boolean);
}

function scoreAgainstKey(query: string, key: string): number {
  const q = normalizeSearchText(query);
  const k = normalizeSearchText(key);
  if (!q || !k) return 0;
  if (q === k || compact(q) === compact(k)) return 100;
  if (k.startsWith(q) || compact(k).startsWith(compact(q))) return 80;
  const qWords = wordsOf(q);
  const kWords = wordsOf(k);
  if (qWords.length > 0 && qWords.every((word) => kWords.some((candidate) => candidate.startsWith(word)))) {
    return 60;
  }
  if (q.length >= 3 && k.includes(q)) return 40;
  if (compact(q).length >= 5 && compact(k).includes(compact(q))) return 40;
  const budget = typoBudget(compact(q) || q);
  const distance = Math.min(levenshtein(compact(q), compact(k)), levenshtein(q, k));
  if (distance > 0 && distance <= budget) return 20 - distance;
  for (const word of kWords) {
    const wordDistance = levenshtein(compact(q), compact(word));
    if (wordDistance > 0 && wordDistance <= typoBudget(compact(q))) return 18 - wordDistance;
  }
  return 0;
}

function bestScore(query: string, keys: readonly string[]): number {
  let best = 0;
  for (const key of keys) {
    best = Math.max(best, scoreAgainstKey(query, key));
  }
  return best;
}

function singleMatch(faculty: FacultyInfo, program: ProgramInfo): ProgramSearchMatch {
  return {
    id: programIdFor(faculty.slug, program.slug),
    label: program.name,
    facultySlug: faculty.slug,
    facultyName: faculty.name,
    programSlug: program.slug,
    programName: program.name,
    isDualDegree: false,
  };
}

function dualMatch(
  facultySlug: string,
  programSlug: string,
  secondaryFacultySlug: string,
  secondaryProgramSlug: string,
  label?: string,
): ProgramSearchMatch | null {
  const faculty = resolveFaculty(facultySlug);
  const secondaryFaculty = resolveFaculty(secondaryFacultySlug);
  if (!faculty || !secondaryFaculty) return null;
  const program = resolveProgram(faculty, programSlug);
  const secondaryProgram = resolveProgram(secondaryFaculty, secondaryProgramSlug);
  if (!program || !secondaryProgram) return null;
  if (faculty.slug === secondaryFaculty.slug && program.slug === secondaryProgram.slug) return null;
  return {
    id: programIdFor(faculty.slug, program.slug, secondaryFaculty.slug, secondaryProgram.slug),
    label: label ?? dualDegreeLabel(faculty.slug, program.slug, secondaryFaculty.slug, secondaryProgram.slug) ?? `${program.name} + ${secondaryProgram.name}`,
    facultySlug: faculty.slug,
    facultyName: faculty.name,
    programSlug: program.slug,
    programName: program.name,
    secondaryFacultySlug: secondaryFaculty.slug,
    secondaryFacultyName: secondaryFaculty.name,
    secondaryProgramSlug: secondaryProgram.slug,
    secondaryProgramName: secondaryProgram.name,
    isDualDegree: true,
  };
}

function catalogEntries(): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const faculty of listFacultiesWithAliases()) {
    for (const program of faculty.programs) {
      if (program.slug === "other") continue;
      const keys = [program.slug, program.name, ...(program.aliases ?? [])];
      entries.push({ match: singleMatch(faculty, program), keys });
    }
  }
  for (const dual of listDualDegrees()) {
    const match = dualMatch(
      dual.facultySlug,
      dual.programSlug,
      dual.secondaryFacultySlug,
      dual.secondaryProgramSlug,
      dual.label,
    );
    if (!match) continue;
    entries.push({
      match,
      keys: [dual.label, ...(dual.aliases ?? [])],
    });
  }
  return entries;
}

const ENTRIES = catalogEntries();

function splitDualQuery(query: string): [string, string] | null {
  const raw = query.toLowerCase().trim();
  const explicit = raw.split(/\s*(?:\+|\/|&|\band\b|\bplus\b)\s*/i).map((part) => part.trim()).filter(Boolean);
  if (explicit.length === 2) return [explicit[0]!, explicit[1]!];
  const normalized = normalizeSearchText(query);
  const tokens = normalized.split(" ").filter(Boolean);
  if (tokens.length < 2) return null;
  for (let i = 1; i < tokens.length; i += 1) {
    const left = tokens.slice(0, i).join(" ");
    const right = tokens.slice(i).join(" ");
    if (bestProgramScore(left) >= 60 && bestProgramScore(right) >= 60) {
      return [left, right];
    }
  }
  return null;
}

function bestProgramScore(query: string): number {
  let best = 0;
  for (const entry of ENTRIES) {
    if (entry.match.isDualDegree) continue;
    best = Math.max(best, bestScore(query, entry.keys));
  }
  return best;
}

function bestProgram(query: string): ProgramSearchMatch | null {
  let winner: { match: ProgramSearchMatch; score: number } | null = null;
  for (const entry of ENTRIES) {
    if (entry.match.isDualDegree) continue;
    const score = bestScore(query, entry.keys);
    if (score <= 0) continue;
    if (!winner || score > winner.score) winner = { match: entry.match, score };
  }
  return winner && winner.score >= 40 ? winner.match : winner && winner.score >= 18 ? winner.match : null;
}

export function searchPrograms(query: string, limit = SEARCH_LIMIT): ProgramSearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const ranked = new Map<string, { match: ProgramSearchMatch; score: number }>();

  const consider = (match: ProgramSearchMatch, score: number) => {
    if (score <= 0) return;
    const existing = ranked.get(match.id);
    if (!existing || score > existing.score) ranked.set(match.id, { match, score });
  };

  for (const entry of ENTRIES) {
    const score = bestScore(trimmed, entry.keys);
    consider(entry.match, score);
  }

  for (const faculty of listFacultiesWithAliases()) {
    const facultyScore = bestScore(trimmed, [faculty.slug, faculty.name, ...(faculty.aliases ?? [])]);
    if (facultyScore < 60) continue;
    for (const program of faculty.programs) {
      if (program.slug === "other") continue;
      consider(singleMatch(faculty, program), Math.min(facultyScore, 55));
    }
  }

  const strongestSingle = [...ranked.values()]
    .filter((item) => !item.match.isDualDegree)
    .reduce((best, item) => Math.max(best, item.score), 0);
  const split = strongestSingle >= 80 ? null : splitDualQuery(trimmed);
  if (split) {
    const left = bestProgram(split[0]);
    const right = bestProgram(split[1]);
    if (left && right) {
      const dual = dualMatch(left.facultySlug, left.programSlug, right.facultySlug, right.programSlug);
      if (dual) consider(dual, 120);
      const swapped = dualMatch(right.facultySlug, right.programSlug, left.facultySlug, left.programSlug);
      if (swapped && swapped.id !== dual?.id) consider(swapped, 90);
    }
  }

  return [...ranked.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.match.isDualDegree !== b.match.isDualDegree) return a.match.isDualDegree ? -1 : 1;
      return a.match.label.localeCompare(b.match.label);
    })
    .slice(0, Math.max(0, limit))
    .map((item) => item.match);
}

export function findProgramMatchById(id: string): ProgramSearchMatch | null {
  const parsed = id.trim();
  for (const entry of ENTRIES) {
    if (entry.match.id === parsed) return entry.match;
  }
  const dual = /^([a-z0-9-]+):([a-z0-9-]+)\+([a-z0-9-]+):([a-z0-9-]+)$/i.exec(parsed);
  if (dual) {
    return dualMatch(dual[1]!, dual[2]!, dual[3]!, dual[4]!);
  }
  const single = /^([a-z0-9-]+):([a-z0-9-]+)$/i.exec(parsed);
  if (!single) return null;
  const faculty = resolveFaculty(single[1]!);
  if (!faculty) return null;
  const program = resolveProgram(faculty, single[2]!);
  if (!program) return null;
  return singleMatch(faculty, program);
}

export function resolvedProgramLabel(
  facultySlug: string | null,
  programSlug: string | null,
  secondaryFacultySlug: string | null,
  secondaryProgramSlug: string | null,
): string | null {
  return dualDegreeLabel(facultySlug, programSlug, secondaryFacultySlug, secondaryProgramSlug);
}
