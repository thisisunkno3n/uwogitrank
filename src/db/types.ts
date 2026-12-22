import type { CodeStatus } from "@/domain/codes";

export type DisplayPreference = "name" | "alias";

export interface UserRecord {
  id: string;
  githubId: number;
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  facultySlug: string | null;
  programSlug: string | null;
  secondaryFacultySlug: string | null;
  secondaryProgramSlug: string | null;
  fullName: string | null;
  alias: string | null;
  displayPreference: DisplayPreference;
  xUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  customAvatarUrl: string | null;
  onboardingCompletedAt: string | null;
  elo: number;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GithubIdentityInput {
  githubId: number;
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
}

export interface ProfilePatch {
  facultySlug?: string | null;
  programSlug?: string | null;
  secondaryFacultySlug?: string | null;
  secondaryProgramSlug?: string | null;
  fullName?: string | null;
  alias?: string | null;
  displayPreference?: DisplayPreference;
  xUrl?: string | null;
  linkedinUrl?: string | null;
  websiteUrl?: string | null;
  customAvatarUrl?: string | null;
}

export interface VerifiedEmailRecord {
  userId: string;
  email: string;
  source: "github" | "code";
  verifiedAt: string;
}

export interface GithubStatsRecord {
  userId: string;
  stars: number;
  mergedPrs: number;
  commits: number;
  starsCapped: boolean;
  mergedPrsCapped: boolean;
  commitsCapped: boolean;
  hasSuccessfulFetch: boolean;
  fetchedAt: string | null;
  fetchError: string | null;
}

export interface SnapshotRecord {
  userId: string;
  capturedOn: string;
  stars: number;
  mergedPrs: number;
  commits: number;
  endorsements: number;
  elo: number;
  rankScore: number;
}

export interface BattleRecord {
  id: string;
  voterId: string;
  leftUserId: string;
  rightUserId: string;
  createdAt: string;
}

/** A listed student with everything a score needs, read in one round trip. */
export interface BoardEntry {
  user: UserRecord;
  stats: GithubStatsRecord | null;
  endorsements: number;
  /** The snapshot a period is measured from. Null for all time, or before the first snapshot. */
  baseline: SnapshotRecord | null;
}

export interface PublicEntry extends BoardEntry {
  endorsedByViewer: boolean;
}

export interface AccountRecord {
  user: UserRecord;
  stats: GithubStatsRecord | null;
  email: string | null;
  endorsements: number;
  /** Logins this student endorses. */
  endorsed: string[];
}

export function emptyProfileFields(): Pick<
  UserRecord,
  | "secondaryFacultySlug"
  | "secondaryProgramSlug"
  | "fullName"
  | "alias"
  | "displayPreference"
  | "xUrl"
  | "linkedinUrl"
  | "websiteUrl"
  | "customAvatarUrl"
  | "onboardingCompletedAt"
> {
  return {
    secondaryFacultySlug: null,
    secondaryProgramSlug: null,
    fullName: null,
    alias: null,
    displayPreference: "name",
    xUrl: null,
    linkedinUrl: null,
    websiteUrl: null,
    customAvatarUrl: null,
    onboardingCompletedAt: null,
  };
}

export interface Store {
  upsertGitHubUser(input: GithubIdentityInput, now: Date): Promise<UserRecord>;
  getUserById(id: string): Promise<UserRecord | null>;
  getUserByLogin(login: string): Promise<UserRecord | null>;
  listVerifiedUsers(): Promise<UserRecord[]>;
  listPublicUsers(): Promise<UserRecord[]>;
  /** Every listed student. `windowStart` picks each baseline snapshot; null skips snapshots. */
  listBoardEntries(windowStart: string | null): Promise<BoardEntry[]>;
  /** One listed student, or null when the login is unknown or has not finished onboarding. */
  getPublicEntry(login: string, viewerId: string | null): Promise<PublicEntry | null>;
  getAccount(userId: string): Promise<AccountRecord | null>;
  listUsersDueForRefresh(today: string, limit: number): Promise<UserRecord[]>;
  countUsersDueForRefresh(today: string): Promise<number>;
  setProfile(userId: string, facultySlug: string, programSlug: string, now: Date): Promise<UserRecord>;
  updateProfile(userId: string, patch: ProfilePatch, now: Date): Promise<UserRecord>;
  completeOnboarding(userId: string, now: Date): Promise<UserRecord>;
  markVerified(userId: string, email: string, source: "github" | "code", now: Date): Promise<UserRecord>;
  getVerifiedEmail(email: string): Promise<VerifiedEmailRecord | null>;
  countCodesSince(userId: string, sinceIso: string): Promise<number>;
  insertVerificationCode(input: {
    userId: string;
    email: string;
    codeHash: string;
    expiresAt: string;
    now: Date;
  }): Promise<void>;
  attemptVerification(input: {
    userId: string;
    email: string;
    codeHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<CodeStatus>;
  toggleEndorsement(endorserId: string, endorseeId: string, now: Date): Promise<{ endorsed: boolean; count: number }>;
  endorsementCounts(userIds: readonly string[]): Promise<Map<string, number>>;
  getGithubStats(userId: string): Promise<GithubStatsRecord | null>;
  saveGithubSuccess(stats: GithubStatsRecord): Promise<void>;
  markRefreshFailed(userId: string, fetchedAt: string, message: string): Promise<void>;
  upsertSnapshot(snapshot: SnapshotRecord): Promise<void>;
  listSnapshots(userId: string): Promise<SnapshotRecord[]>;
  recordRefresh(stats: GithubStatsRecord, snapshot: SnapshotRecord): Promise<void>;
  createBattle(input: { voterId: string; leftUserId: string; rightUserId: string; now: Date }): Promise<BattleRecord>;
  getBattle(id: string): Promise<BattleRecord | null>;
  votedPairOnDay(voterId: string, leftUserId: string, rightUserId: string, day: string): Promise<boolean>;
  applyVote(input: {
    battleId: string;
    voterId: string;
    winnerId: string;
    day: string;
    now: Date;
    nextElo: (left: UserRecord, right: UserRecord) => { left: number; right: number };
  }): Promise<{ leftElo: number; rightElo: number }>;
  acquireJobLock(name: string, until: Date, now: Date): Promise<boolean>;
  releaseJobLock(name: string, now: Date): Promise<void>;
}
