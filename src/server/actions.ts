import { updateElo } from "@/domain/elo";
import { HttpError } from "@/domain/http";
import {
  dualDegreeLabel,
  facultyName,
  parseProgramId,
  programExists,
  programName,
  resolveFaculty,
  resolveProgram,
  type FacultyInfo,
  type ProgramInfo,
} from "@/domain/faculties";
import { findProgramMatchById } from "@/domain/programSearch";
import {
  effectiveAvatarUrl,
  effectiveDisplayName,
  normalizeAlias,
  normalizeAvatarUrl,
  normalizeFullName,
  normalizeLinkedinUrl,
  normalizeWebsiteUrl,
  normalizeXUrl,
  isPubliclyListed,
  onboardingState,
  parseDisplayPreference,
} from "@/domain/profile";
import { utcDate } from "@/domain/dates";
import { CODE_MAX_ATTEMPTS, CODE_TTL_MS, type CodeStatus } from "@/domain/codes";
import { normalizeUwoEmail } from "@/domain/emailAddress";
import { pickPair } from "@/domain/pair";
import { parsePeriod, periodScore, type Period } from "@/domain/periods";
import { rankScore, type ScoreParts } from "@/domain/score";
import { StoreError } from "@/db/errors";
import type { GithubStatsRecord, ProfilePatch, Store, UserRecord } from "@/db/types";
import { pickVerifiedUwoEmail } from "@/auth/uwoEmail";
import { generateNumericCode, hashVerificationCode } from "@/auth/tokens";
import type { GitHubIdentity } from "@/auth/githubOAuth";
import type { VerificationEmailSender } from "@/email/sender";
import type { VerificationCodeSink } from "@/email/sink";

const RESEND_COOLDOWN_MS = 60_000;
const HOURLY_CODE_LIMIT = 5;

export function mapStoreError(error: StoreError): HttpError {
  switch (error.code) {
    case "conflict":
      return new HttpError(409, "That GitHub login or email is already in use.", "conflict");
    case "bad_login":
      return new HttpError(400, "That GitHub login cannot be stored.", "bad_login");
    case "bad_email":
      return new HttpError(400, "Use a @uwo.ca email.", "not_uwo");
    case "self":
      return new HttpError(400, "You cannot endorse yourself.", "self_endorse");
    case "not_found":
      return new HttpError(404, "Not found.", "not_found");
    case "already_voted":
      return new HttpError(409, "You already voted on this battle.", "already_voted");
    case "pair_already_voted":
      return new HttpError(409, "You already voted on this pair today.", "pair_already_voted");
    case "bad_winner":
      return new HttpError(400, "Winner must be one of the two profiles.", "bad_winner");
    case "not_voter":
      return new HttpError(403, "Only the student who opened this battle can vote.", "not_voter");
    case "bad_battle":
      return new HttpError(400, "That battle is not valid.", "bad_battle");
    default:
      return new HttpError(500, "Something went wrong.", "internal");
  }
}

async function verifiedUser(store: Store, userId: string): Promise<UserRecord> {
  const user = await store.getUserById(userId);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  if (!user.verifiedAt) throw new HttpError(403, "Verify a @uwo.ca email first.", "unverified");
  return user;
}

async function rankedUser(store: Store, userId: string): Promise<UserRecord> {
  const user = await verifiedUser(store, userId);
  if (!isPubliclyListed(user)) {
    throw new HttpError(403, "Finish onboarding before joining the leaderboard.", "onboarding_incomplete");
  }
  return user;
}

export async function completeGitHubLogin(store: Store, identity: GitHubIdentity, now: Date): Promise<UserRecord> {
  try {
    const user = await store.upsertGitHubUser(
      {
        githubId: identity.githubId,
        login: identity.login,
        displayName: identity.displayName,
        avatarUrl: identity.avatarUrl,
        htmlUrl: identity.htmlUrl,
      },
      now,
    );
    const email = pickVerifiedUwoEmail(identity.emails);
    if (!email) return user;
    const taken = await store.getVerifiedEmail(email);
    if (taken && taken.userId !== user.id) {
      throw new HttpError(409, "That @uwo.ca email is already verified on another account.", "email_taken");
    }
    if (user.verifiedAt) return user;
    return await store.markVerified(user.id, email, "github", now);
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
}

export async function requestVerificationCode(input: {
  store: Store;
  userId: string;
  rawEmail: string;
  now: Date;
  codePepper: string;
  email: VerificationEmailSender;
  sink: VerificationCodeSink;
  devSinkEnabled: boolean;
  generateCode?: () => string;
}): Promise<{ ok: true; delivered: boolean; reason: string; devSink?: true }> {
  const user = await input.store.getUserById(input.userId);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  if (user.verifiedAt) throw new HttpError(400, "This account is already verified.", "already_verified");
  const email = normalizeUwoEmail(input.rawEmail);
  if (!email) throw new HttpError(400, "Use a @uwo.ca email.", "not_uwo");
  const taken = await input.store.getVerifiedEmail(email);
  if (taken) throw new HttpError(409, "That email is already verified.", "email_taken");
  if (!input.codePepper) throw new HttpError(503, "CODE_PEPPER is not set.", "codes_unconfigured");
  const hourAgo = new Date(input.now.getTime() - 60 * 60 * 1000).toISOString();
  const minuteAgo = new Date(input.now.getTime() - RESEND_COOLDOWN_MS).toISOString();
  if ((await input.store.countCodesSince(user.id, minuteAgo)) > 0) {
    throw new HttpError(429, "Wait a minute before requesting another code.", "rate_limited");
  }
  if ((await input.store.countCodesSince(user.id, hourAgo)) >= HOURLY_CODE_LIMIT) {
    throw new HttpError(429, "Too many codes requested this hour.", "rate_limited");
  }
  const code = (input.generateCode ?? generateNumericCode)();
  const codeHash = hashVerificationCode(input.codePepper, user.id, email, code);
  const expiresAt = new Date(input.now.getTime() + CODE_TTL_MS).toISOString();
  await input.store.insertVerificationCode({ userId: user.id, email, codeHash, expiresAt, now: input.now });
  const sent = await input.email.sendVerificationCode({ to: email, code, minutesValid: 15 });
  if (input.devSinkEnabled) {
    await input.sink.put({ userId: user.id, email, code, expiresAt });
  }
  return {
    ok: true,
    delivered: sent.delivered,
    reason: sent.reason,
    ...(input.devSinkEnabled ? { devSink: true as const } : {}),
  };
}

const CODE_MESSAGES: Record<Exclude<CodeStatus, "ok">, { status: number; message: string }> = {
  missing: { status: 400, message: "Request a code first." },
  invalid: { status: 400, message: "That code does not match." },
  expired: { status: 400, message: "That code has expired. Request a new one." },
  too_many_attempts: { status: 429, message: "Too many attempts. Request a new code." },
};

export async function confirmVerificationCode(input: {
  store: Store;
  userId: string;
  rawEmail: string;
  code: string;
  now: Date;
  codePepper: string;
}): Promise<{ ok: true; verified: true }> {
  const user = await input.store.getUserById(input.userId);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  if (user.verifiedAt) throw new HttpError(400, "This account is already verified.", "already_verified");
  const email = normalizeUwoEmail(input.rawEmail);
  if (!email) throw new HttpError(400, "Use a @uwo.ca email.", "not_uwo");
  if (!/^\d{6}$/.test(input.code)) throw new HttpError(400, "Enter the 6 digit code.", "bad_code");
  if (!input.codePepper) throw new HttpError(503, "CODE_PEPPER is not set.", "codes_unconfigured");
  const taken = await input.store.getVerifiedEmail(email);
  if (taken && taken.userId !== user.id) throw new HttpError(409, "That email is already verified.", "email_taken");
  const codeHash = hashVerificationCode(input.codePepper, user.id, email, input.code);
  const status = await input.store.attemptVerification({
    userId: user.id,
    email,
    codeHash,
    now: input.now,
    maxAttempts: CODE_MAX_ATTEMPTS,
  });
  if (status !== "ok") {
    const mapped = CODE_MESSAGES[status];
    throw new HttpError(mapped.status, mapped.message, status);
  }
  try {
    await input.store.markVerified(user.id, email, "code", input.now);
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
  return { ok: true, verified: true };
}

function resolveCatalogPair(facultyInput: string, programInput: string): { faculty: FacultyInfo; program: ProgramInfo } {
  const faculty = resolveFaculty(facultyInput);
  if (!faculty) throw new HttpError(400, "Unknown faculty.", "bad_faculty");
  const program = resolveProgram(faculty, programInput);
  if (!program) throw new HttpError(400, "Unknown program for that faculty. Choose Other if yours is not listed.", "bad_program");
  return { faculty, program };
}

function pairsDiffer(
  facultySlug: string | null,
  programSlug: string | null,
  secondaryFacultySlug: string | null,
  secondaryProgramSlug: string | null,
): boolean {
  if (!secondaryFacultySlug && !secondaryProgramSlug) return true;
  if (!secondaryFacultySlug || !secondaryProgramSlug) return false;
  return facultySlug !== secondaryFacultySlug || programSlug !== secondaryProgramSlug;
}

export async function updateProfile(
  store: Store,
  userId: string,
  facultyInput: string,
  programInput: string,
  now: Date,
): Promise<UserRecord> {
  return updateMyProfile(store, userId, { faculty: facultyInput, program: programInput }, now);
}

export interface ProfileUpdateInput {
  faculty?: unknown;
  program?: unknown;
  secondaryFaculty?: unknown;
  secondaryProgram?: unknown;
  programId?: unknown;
  fullName?: unknown;
  alias?: unknown;
  displayPreference?: unknown;
  xUrl?: unknown;
  linkedinUrl?: unknown;
  websiteUrl?: unknown;
  customAvatarUrl?: unknown;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new HttpError(400, `${field} must be a string.`, "bad_json");
  return value;
}

export async function updateMyProfile(
  store: Store,
  userId: string,
  body: ProfileUpdateInput,
  now: Date,
): Promise<UserRecord> {
  const user = await store.getUserById(userId);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  const patch: ProfilePatch = {};

  const programId = optionalString(body.programId, "programId");
  if (programId !== undefined) {
    if (!programId.trim()) throw new HttpError(400, "Unknown program.", "bad_program");
    const match = findProgramMatchById(programId) ?? (() => {
      const parsed = parseProgramId(programId);
      if (!parsed) return null;
      return findProgramMatchById(
        parsed.secondaryFacultySlug && parsed.secondaryProgramSlug
          ? `${parsed.facultySlug}:${parsed.programSlug}+${parsed.secondaryFacultySlug}:${parsed.secondaryProgramSlug}`
          : `${parsed.facultySlug}:${parsed.programSlug}`,
      );
    })();
    if (!match) throw new HttpError(400, "Unknown program.", "bad_program");
    patch.facultySlug = match.facultySlug;
    patch.programSlug = match.programSlug;
    patch.secondaryFacultySlug = match.secondaryFacultySlug ?? null;
    patch.secondaryProgramSlug = match.secondaryProgramSlug ?? null;
  }

  const facultyInput = optionalString(body.faculty, "faculty");
  const programInput = optionalString(body.program, "program");
  if ((facultyInput !== undefined) !== (programInput !== undefined) && programId === undefined) {
    throw new HttpError(400, "Send faculty and program together.", "bad_json");
  }
  if (facultyInput !== undefined && programInput !== undefined) {
    const resolved = resolveCatalogPair(facultyInput, programInput);
    patch.facultySlug = resolved.faculty.slug;
    patch.programSlug = resolved.program.slug;
  }

  const secondaryFacultyInput = optionalString(body.secondaryFaculty, "secondaryFaculty");
  const secondaryProgramInput = optionalString(body.secondaryProgram, "secondaryProgram");
  if (secondaryFacultyInput !== undefined || secondaryProgramInput !== undefined) {
    const facultyValue = secondaryFacultyInput ?? "";
    const programValue = secondaryProgramInput ?? "";
    if (!facultyValue.trim() && !programValue.trim()) {
      patch.secondaryFacultySlug = null;
      patch.secondaryProgramSlug = null;
    } else {
      if (!facultyValue.trim() || !programValue.trim()) {
        throw new HttpError(400, "Send secondaryFaculty and secondaryProgram together.", "bad_secondary");
      }
      const resolved = resolveCatalogPair(facultyValue, programValue);
      patch.secondaryFacultySlug = resolved.faculty.slug;
      patch.secondaryProgramSlug = resolved.program.slug;
    }
  }

  const fullName = optionalString(body.fullName, "fullName");
  if (fullName !== undefined) patch.fullName = normalizeFullName(fullName);
  const alias = optionalString(body.alias, "alias");
  if (alias !== undefined) patch.alias = normalizeAlias(alias);
  const displayPreference = optionalString(body.displayPreference, "displayPreference");
  if (displayPreference !== undefined) patch.displayPreference = parseDisplayPreference(displayPreference);
  const xUrl = optionalString(body.xUrl, "xUrl");
  if (xUrl !== undefined) patch.xUrl = normalizeXUrl(xUrl);
  const linkedinUrl = optionalString(body.linkedinUrl, "linkedinUrl");
  if (linkedinUrl !== undefined) patch.linkedinUrl = normalizeLinkedinUrl(linkedinUrl);
  const websiteUrl = optionalString(body.websiteUrl, "websiteUrl");
  if (websiteUrl !== undefined) patch.websiteUrl = normalizeWebsiteUrl(websiteUrl);
  const customAvatarUrl = optionalString(body.customAvatarUrl, "customAvatarUrl");
  if (customAvatarUrl !== undefined) patch.customAvatarUrl = normalizeAvatarUrl(customAvatarUrl);

  if (Object.keys(patch).length === 0) {
    throw new HttpError(400, "Send at least one profile field.", "bad_json");
  }

  const nextFaculty = patch.facultySlug !== undefined ? patch.facultySlug : user.facultySlug;
  const nextProgram = patch.programSlug !== undefined ? patch.programSlug : user.programSlug;
  const nextSecondaryFaculty =
    patch.secondaryFacultySlug !== undefined ? patch.secondaryFacultySlug : user.secondaryFacultySlug;
  const nextSecondaryProgram =
    patch.secondaryProgramSlug !== undefined ? patch.secondaryProgramSlug : user.secondaryProgramSlug;
  if (!pairsDiffer(nextFaculty, nextProgram, nextSecondaryFaculty, nextSecondaryProgram)) {
    throw new HttpError(400, "The secondary program must be different from the primary program.", "bad_secondary");
  }
  if ((nextSecondaryFaculty && !nextSecondaryProgram) || (!nextSecondaryFaculty && nextSecondaryProgram)) {
    throw new HttpError(400, "Send secondaryFaculty and secondaryProgram together.", "bad_secondary");
  }

  try {
    return await store.updateProfile(user.id, patch, now);
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
}

export async function completeOnboarding(store: Store, userId: string, now: Date): Promise<UserRecord> {
  const user = await store.getUserById(userId);
  if (!user) throw new HttpError(401, "Sign in required.", "unauthenticated");
  if (!user.verifiedAt) throw new HttpError(403, "Verify a @uwo.ca email first.", "unverified");
  if (!user.facultySlug || !user.programSlug) {
    throw new HttpError(400, "Pick a faculty and program before finishing onboarding.", "profile_incomplete");
  }
  try {
    return await store.completeOnboarding(user.id, now);
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
}

export async function requestPendingEmail(store: Store, rawEmail: string): Promise<string> {
  const email = normalizeUwoEmail(rawEmail);
  if (!email) throw new HttpError(400, "Use a @uwo.ca email.", "not_uwo");
  const taken = await store.getVerifiedEmail(email);
  if (taken) throw new HttpError(409, "That email is already verified.", "email_taken");
  return email;
}

export interface ContributorJson {
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
  githubUrl: string;
}

export interface LeaderboardRow {
  rank: number;
  contributor: ContributorJson;
  faculty: { slug: string; name: string } | null;
  program: { slug: string; name: string } | null;
  secondaryFaculty: { slug: string; name: string } | null;
  secondaryProgram: { slug: string; name: string } | null;
  programLabel: string | null;
  xUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  endorse: { count: number; endorsedByMe: boolean };
  elo: number;
  score: number;
  share: { path: string; url: string };
  breakdown: ScoreParts & { baselineOn: string | null; windowStart: string | null };
}

function contributorOf(user: UserRecord): ContributorJson {
  return {
    login: user.login,
    displayName: effectiveDisplayName(user),
    avatarUrl: effectiveAvatarUrl(user),
    githubUrl: user.htmlUrl ?? `https://github.com/${user.login}`,
  };
}

function namedPair(
  facultySlug: string | null,
  programSlug: string | null,
): { faculty: { slug: string; name: string } | null; program: { slug: string; name: string } | null } {
  const faculty = facultySlug ? resolveFaculty(facultySlug) : null;
  const program = faculty && programSlug ? resolveProgram(faculty, programSlug) : null;
  return {
    faculty: faculty
      ? { slug: faculty.slug, name: faculty.name }
      : facultySlug
        ? { slug: facultySlug, name: facultyName(facultySlug) ?? facultySlug }
        : null,
    program: program
      ? { slug: program.slug, name: program.name }
      : programSlug
        ? { slug: programSlug, name: programName(facultySlug, programSlug) ?? programSlug }
        : null,
  };
}

function catalogPair(user: UserRecord): {
  faculty: { slug: string; name: string } | null;
  program: { slug: string; name: string } | null;
  secondaryFaculty: { slug: string; name: string } | null;
  secondaryProgram: { slug: string; name: string } | null;
  programLabel: string | null;
} {
  const primary = namedPair(user.facultySlug, user.programSlug);
  const secondary = namedPair(user.secondaryFacultySlug, user.secondaryProgramSlug);
  return {
    faculty: primary.faculty,
    program: primary.program,
    secondaryFaculty: secondary.faculty,
    secondaryProgram: secondary.program,
    programLabel: dualDegreeLabel(
      user.facultySlug,
      user.programSlug,
      user.secondaryFacultySlug,
      user.secondaryProgramSlug,
    ),
  };
}

function socialsOf(user: UserRecord): { xUrl: string | null; linkedinUrl: string | null; websiteUrl: string | null } {
  return { xUrl: user.xUrl, linkedinUrl: user.linkedinUrl, websiteUrl: user.websiteUrl };
}

function countsFrom(stats: GithubStatsRecord | undefined): Pick<ScoreParts, "stars" | "mergedPrs" | "commits"> {
  if (!stats?.hasSuccessfulFetch) return { stars: 0, mergedPrs: 0, commits: 0 };
  return { stars: stats.stars, mergedPrs: stats.mergedPrs, commits: stats.commits };
}

function userMatches(
  user: UserRecord,
  faculty: FacultyInfo | null,
  program: ProgramInfo | null,
  programQuery: string | null,
): boolean {
  const facultySlugs = [user.facultySlug, user.secondaryFacultySlug].filter((slug): slug is string => Boolean(slug));
  const programSlugs = [user.programSlug, user.secondaryProgramSlug].filter((slug): slug is string => Boolean(slug));
  if (faculty && !facultySlugs.includes(faculty.slug)) return false;
  if (program && !programSlugs.includes(program.slug)) return false;
  if (!program && programQuery) {
    const key = programQuery.trim().toLowerCase();
    const pairs: Array<{ facultySlug: string; programSlug: string }> = [];
    if (user.facultySlug && user.programSlug) pairs.push({ facultySlug: user.facultySlug, programSlug: user.programSlug });
    if (user.secondaryFacultySlug && user.secondaryProgramSlug) {
      pairs.push({ facultySlug: user.secondaryFacultySlug, programSlug: user.secondaryProgramSlug });
    }
    return pairs.some((pair) => {
      const userFaculty = resolveFaculty(pair.facultySlug);
      if (!userFaculty) return pair.programSlug === key;
      const userProgram = resolveProgram(userFaculty, pair.programSlug);
      if (!userProgram) return pair.programSlug === key;
      return userProgram.slug === key || userProgram.name.toLowerCase() === key;
    });
  }
  return true;
}

export async function buildLeaderboard(input: {
  store: Store;
  periodRaw: string | null;
  facultyRaw: string | null;
  programRaw: string | null;
  viewerId: string | null;
  publicAppUrl: string;
  now: Date;
}): Promise<{
  period: Period;
  faculty: string | null;
  program: string | null;
  generatedAt: string;
  rows: LeaderboardRow[];
}> {
  let period: Period;
  try {
    period = parsePeriod(input.periodRaw);
  } catch {
    throw new HttpError(400, "Period must be 7d, 30d, 1y, or all.", "bad_period");
  }
  const faculty = input.facultyRaw ? resolveFaculty(input.facultyRaw) : null;
  if (input.facultyRaw && !faculty) throw new HttpError(400, "Unknown faculty.", "bad_faculty");
  let program: ProgramInfo | null = null;
  if (input.programRaw && faculty) {
    program = resolveProgram(faculty, input.programRaw);
    if (!program) throw new HttpError(400, "Unknown program for that faculty.", "bad_program");
  } else if (input.programRaw && !programExists(input.programRaw)) {
    throw new HttpError(400, "Unknown program.", "bad_program");
  }

  const users = (await input.store.listPublicUsers()).filter((user) =>
    userMatches(user, faculty, program, input.programRaw),
  );
  const ids = users.map((user) => user.id);
  const today = utcDate(input.now);
  const windowStart = period === "all" ? null : periodScore({ period, today, current: emptyParts(), snapshots: [] }).windowStart;
  const [stats, endorsements, endorsed, candidates] = await Promise.all([
    input.store.githubStatsFor(ids),
    input.store.endorsementCounts(ids),
    input.viewerId ? input.store.endorsedEndorseeIds(input.viewerId) : Promise.resolve(new Set<string>()),
    windowStart ? input.store.snapshotCandidates(ids, windowStart) : Promise.resolve(new Map()),
  ]);

  const rows: LeaderboardRow[] = users.map((user) => {
    const github = countsFrom(stats.get(user.id));
    const current: ScoreParts = {
      ...github,
      endorsements: endorsements.get(user.id) ?? 0,
      elo: user.elo,
    };
    const scored = periodScore({
      period,
      today,
      current,
      snapshots: candidates.get(user.id) ?? [],
    });
    const labels = catalogPair(user);
    return {
      rank: 0,
      contributor: contributorOf(user),
      faculty: labels.faculty,
      program: labels.program,
      secondaryFaculty: labels.secondaryFaculty,
      secondaryProgram: labels.secondaryProgram,
      programLabel: labels.programLabel,
      ...socialsOf(user),
      endorse: { count: current.endorsements, endorsedByMe: endorsed.has(user.id) },
      elo: user.elo,
      score: scored.score,
      share: shareLink(user.login, input.publicAppUrl),
      breakdown: { ...scored.parts, baselineOn: scored.baselineOn, windowStart: scored.windowStart },
    };
  });

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.elo !== a.elo) return b.elo - a.elo;
    return a.contributor.login.localeCompare(b.contributor.login);
  });
  rows.forEach((row, index) => {
    row.rank = index + 1;
  });

  return {
    period,
    faculty: faculty?.slug ?? null,
    program: program?.slug ?? (input.programRaw ? input.programRaw.trim().toLowerCase() : null),
    generatedAt: input.now.toISOString(),
    rows,
  };
}

function emptyParts(): ScoreParts {
  return { stars: 0, mergedPrs: 0, commits: 0, endorsements: 0, elo: 1200 };
}

function shareLink(login: string, publicAppUrl: string): { path: string; url: string } {
  const path = `/u/${login}`;
  return { path, url: `${publicAppUrl}${path}` };
}

async function scoreUser(input: {
  store: Store;
  user: UserRecord;
  viewerId: string | null;
  period: Period;
  publicAppUrl: string;
  now: Date;
  endorsed?: Set<string>;
  endorsementCount?: number;
  stats?: GithubStatsRecord;
  snapshots?: { capturedOn: string; stars: number; mergedPrs: number; commits: number }[];
}): Promise<LeaderboardRow> {
  const today = utcDate(input.now);
  const endorsementCount = input.endorsementCount ?? (await input.store.endorsementCounts([input.user.id])).get(input.user.id) ?? 0;
  const stats = input.stats ?? (await input.store.getGithubStats(input.user.id)) ?? undefined;
  const endorsed = input.endorsed ?? (input.viewerId ? await input.store.endorsedEndorseeIds(input.viewerId) : new Set<string>());
  const current: ScoreParts = { ...countsFrom(stats), endorsements: endorsementCount, elo: input.user.elo };
  const preview = periodScore({ period: input.period, today, current, snapshots: [] });
  const snapshots =
    input.snapshots ??
    (preview.windowStart
      ? ((await input.store.snapshotCandidates([input.user.id], preview.windowStart)).get(input.user.id) ?? [])
      : []);
  const scored = periodScore({ period: input.period, today, current, snapshots });
  const labels = catalogPair(input.user);
  return {
    rank: 0,
    contributor: contributorOf(input.user),
    faculty: labels.faculty,
    program: labels.program,
    secondaryFaculty: labels.secondaryFaculty,
    secondaryProgram: labels.secondaryProgram,
    programLabel: labels.programLabel,
    ...socialsOf(input.user),
    endorse: { count: endorsementCount, endorsedByMe: endorsed.has(input.user.id) },
    elo: input.user.elo,
    score: scored.score,
    share: shareLink(input.user.login, input.publicAppUrl),
    breakdown: { ...scored.parts, baselineOn: scored.baselineOn, windowStart: scored.windowStart },
  };
}

export async function getPublicProfile(input: {
  store: Store;
  login: string;
  viewerId: string | null;
  publicAppUrl: string;
  now: Date;
}) {
  const user = await input.store.getUserByLogin(input.login);
  if (!isPubliclyListed(user)) throw new HttpError(404, "Student not found.", "not_found");
  const row = await scoreUser({
    store: input.store,
    user,
    viewerId: input.viewerId,
    period: "all",
    publicAppUrl: input.publicAppUrl,
    now: input.now,
  });
  const stats = await input.store.getGithubStats(user.id);
  return {
    ...row,
    stats: {
      stars: stats?.hasSuccessfulFetch ? stats.stars : 0,
      mergedPrs: stats?.hasSuccessfulFetch ? stats.mergedPrs : 0,
      commits: stats?.hasSuccessfulFetch ? stats.commits : 0,
      starsCapped: stats?.starsCapped ?? false,
      mergedPrsCapped: stats?.mergedPrsCapped ?? false,
      commitsCapped: stats?.commitsCapped ?? false,
      fetchedAt: stats?.fetchedAt ?? null,
    },
  };
}

export async function toggleEndorsementForLogin(store: Store, endorserId: string, login: string, now: Date, publicAppUrl: string) {
  const endorser = await rankedUser(store, endorserId);
  const endorsee = await store.getUserByLogin(login);
  if (!isPubliclyListed(endorsee)) throw new HttpError(404, "Student not found.", "not_found");
  if (endorser.id === endorsee.id) throw new HttpError(400, "You cannot endorse yourself.", "self_endorse");
  try {
    const result = await store.toggleEndorsement(endorser.id, endorsee.id, now);
    const profile = await getPublicProfile({
      store,
      login: endorsee.login,
      viewerId: endorser.id,
      publicAppUrl,
      now,
    });
    return { endorsed: result.endorsed, count: result.count, score: profile.score };
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
}

export async function openBattle(store: Store, voterId: string, rng: () => number, now: Date, publicAppUrl: string) {
  const voter = await rankedUser(store, voterId);
  const pool = (await store.listPublicUsers()).filter((user) => user.id !== voter.id);
  if (pool.length < 2) {
    throw new HttpError(409, "Need at least two other students on the leaderboard.", "not_enough_profiles");
  }
  const day = utcDate(now);
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const [left, right] = pickPair(pool, rng);
    if (await store.votedPairOnDay(voter.id, left.id, right.id, day)) continue;
    let battle;
    try {
      battle = await store.createBattle({ voterId: voter.id, leftUserId: left.id, rightUserId: right.id, now });
    } catch (error) {
      if (error instanceof StoreError) throw mapStoreError(error);
      throw error;
    }
    const [leftProfile, rightProfile] = await Promise.all([
      getPublicProfile({ store, login: left.login, viewerId: voter.id, publicAppUrl, now }),
      getPublicProfile({ store, login: right.login, viewerId: voter.id, publicAppUrl, now }),
    ]);
    return { battleId: battle.id, left: leftProfile, right: rightProfile };
  }
  throw new HttpError(409, "No new pair is available today.", "no_fresh_pair");
}

export async function castVote(input: {
  store: Store;
  voterId: string;
  battleId: string;
  winnerId?: string;
  winnerLogin?: string;
  now: Date;
  publicAppUrl: string;
}) {
  const voter = await rankedUser(input.store, input.voterId);
  const battle = await input.store.getBattle(input.battleId);
  if (!battle) throw new HttpError(404, "Battle not found.", "not_found");
  const left = await input.store.getUserById(battle.leftUserId);
  const right = await input.store.getUserById(battle.rightUserId);
  if (!isPubliclyListed(left) || !isPubliclyListed(right)) throw new HttpError(404, "Battle not found.", "not_found");
  let winnerId = input.winnerId ?? "";
  if (!winnerId && input.winnerLogin) {
    const match = [left, right].find((user) => user.login.toLowerCase() === input.winnerLogin?.toLowerCase());
    if (!match) throw new HttpError(400, "Winner must be one of the two profiles.", "bad_winner");
    winnerId = match.id;
  }
  if (!winnerId) throw new HttpError(400, "Send winnerLogin or winnerId.", "bad_winner");
  try {
    const result = await input.store.applyVote({
      battleId: battle.id,
      voterId: voter.id,
      winnerId,
      day: utcDate(input.now),
      now: input.now,
      nextElo: (leftUser, rightUser) => {
        const next = updateElo(leftUser.elo, rightUser.elo, winnerId === leftUser.id);
        return { left: next.a, right: next.b };
      },
    });
    const [leftProfile, rightProfile] = await Promise.all([
      getPublicProfile({ store: input.store, login: left.login, viewerId: voter.id, publicAppUrl: input.publicAppUrl, now: input.now }),
      getPublicProfile({ store: input.store, login: right.login, viewerId: voter.id, publicAppUrl: input.publicAppUrl, now: input.now }),
    ]);
    return {
      battleId: battle.id,
      winnerId,
      left: { login: left.login, elo: result.leftElo, score: leftProfile.score },
      right: { login: right.login, elo: result.rightElo, score: rightProfile.score },
    };
  } catch (error) {
    if (error instanceof StoreError) throw mapStoreError(error);
    throw error;
  }
}

export async function myAccount(store: Store, user: UserRecord, publicAppUrl: string, now: Date) {
  const email = await store.verifiedEmailForUser(user.id);
  const stats = await store.getGithubStats(user.id);
  const score = isPubliclyListed(user)
    ? (
        await getPublicProfile({ store, login: user.login, viewerId: user.id, publicAppUrl, now })
      ).score
    : rankScore({
        stars: stats?.hasSuccessfulFetch ? stats.stars : 0,
        mergedPrs: stats?.hasSuccessfulFetch ? stats.mergedPrs : 0,
        commits: stats?.hasSuccessfulFetch ? stats.commits : 0,
        endorsements: 0,
        elo: user.elo,
      });
  const labels = catalogPair(user);
  return {
    login: user.login,
    displayName: user.displayName,
    githubUrl: user.htmlUrl ?? `https://github.com/${user.login}`,
    verified: Boolean(user.verifiedAt),
    email: email?.email ?? null,
    faculty: facultyName(user.facultySlug),
    facultySlug: user.facultySlug,
    program: programName(user.facultySlug, user.programSlug),
    programSlug: user.programSlug,
    secondaryFaculty: labels.secondaryFaculty?.name ?? null,
    secondaryFacultySlug: user.secondaryFacultySlug,
    secondaryProgram: labels.secondaryProgram?.name ?? null,
    secondaryProgramSlug: user.secondaryProgramSlug,
    programLabel: labels.programLabel,
    fullName: user.fullName,
    alias: user.alias,
    displayPreference: user.displayPreference,
    xUrl: user.xUrl,
    linkedinUrl: user.linkedinUrl,
    websiteUrl: user.websiteUrl,
    customAvatarUrl: user.customAvatarUrl,
    avatarUrl: user.avatarUrl,
    effectiveDisplayName: effectiveDisplayName(user),
    effectiveAvatarUrl: effectiveAvatarUrl(user),
    onboardingCompletedAt: user.onboardingCompletedAt,
    onboarding: onboardingState(user),
    elo: user.elo,
    score,
    refreshError: stats?.fetchError ?? null,
  };
}
