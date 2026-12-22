import { randomUUID } from "node:crypto";
import { judgeVerificationCode, type CodeStatus } from "@/domain/codes";
import { isUwoEmail } from "@/domain/emailAddress";
import { startOfUtcDay } from "@/domain/dates";
import { isGitHubLogin } from "@/domain/login";
import { pairKey } from "@/domain/pair";
import { StoreError } from "@/db/errors";
import type {
  AccountRecord,
  BattleRecord,
  BoardEntry,
  GithubIdentityInput,
  GithubStatsRecord,
  ProfilePatch,
  PublicEntry,
  SnapshotRecord,
  Store,
  UserRecord,
  VerifiedEmailRecord,
} from "@/db/types";
import { emptyProfileFields } from "@/db/types";
import { selectBaseline } from "@/domain/periods";
import { isPubliclyListed } from "@/domain/profile";

interface CodeRow {
  id: string;
  userId: string;
  email: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  consumedAt: string | null;
  createdAt: string;
}

interface EndorsementRow {
  endorserId: string;
  endorseeId: string;
  createdAt: string;
}

interface VoteRow {
  battleId: string;
  voterId: string;
  winnerId: string;
  pairKey: string;
  voteDay: string;
  createdAt: string;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryStore implements Store {
  private readonly users = new Map<string, UserRecord>();
  private readonly byGithub = new Map<number, string>();
  private readonly byLogin = new Map<string, string>();
  private readonly emails = new Map<string, VerifiedEmailRecord>();
  private readonly codes: CodeRow[] = [];
  private readonly endorsements = new Map<string, EndorsementRow>();
  private readonly stats = new Map<string, GithubStatsRecord>();
  private readonly snapshots: SnapshotRecord[] = [];
  private readonly battles = new Map<string, BattleRecord>();
  private readonly votes: VoteRow[] = [];
  private readonly locks = new Map<string, string>();

  setElo(userId: string, elo: number): void {
    const user = this.users.get(userId);
    if (!user) throw new StoreError("not_found");
    user.elo = elo;
  }

  async upsertGitHubUser(input: GithubIdentityInput, now: Date): Promise<UserRecord> {
    if (!isGitHubLogin(input.login)) throw new StoreError("bad_login");
    const stamp = now.toISOString();
    const existingId = this.byGithub.get(input.githubId);
    if (existingId) {
      const user = this.users.get(existingId);
      if (!user) throw new StoreError("not_found");
      const previous = user.login.toLowerCase();
      const next = input.login.toLowerCase();
      if (previous !== next) {
        const occupant = this.byLogin.get(next);
        if (occupant && occupant !== user.id) throw new StoreError("conflict");
        this.byLogin.delete(previous);
        this.byLogin.set(next, user.id);
      }
      user.login = input.login;
      user.displayName = input.displayName;
      user.avatarUrl = input.avatarUrl;
      user.htmlUrl = input.htmlUrl;
      user.updatedAt = stamp;
      return clone(user);
    }
    if (this.byLogin.has(input.login.toLowerCase())) throw new StoreError("conflict");
    const user: UserRecord = {
      id: randomUUID(),
      githubId: input.githubId,
      login: input.login,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      htmlUrl: input.htmlUrl,
      facultySlug: null,
      programSlug: null,
      ...emptyProfileFields(),
      elo: 1200,
      verifiedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    this.users.set(user.id, user);
    this.byGithub.set(user.githubId, user.id);
    this.byLogin.set(user.login.toLowerCase(), user.id);
    return clone(user);
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const user = this.users.get(id);
    return user ? clone(user) : null;
  }

  async getUserByLogin(login: string): Promise<UserRecord | null> {
    const id = this.byLogin.get(login.toLowerCase());
    if (!id) return null;
    const user = this.users.get(id);
    return user ? clone(user) : null;
  }

  async listVerifiedUsers(): Promise<UserRecord[]> {
    return [...this.users.values()]
      .filter((user) => user.verifiedAt)
      .sort((a, b) => a.login.localeCompare(b.login))
      .map((user) => clone(user));
  }

  async listPublicUsers(): Promise<UserRecord[]> {
    return [...this.users.values()]
      .filter((user) => isPubliclyListed(user))
      .sort((a, b) => a.login.localeCompare(b.login))
      .map((user) => clone(user));
  }

  async listBoardEntries(windowStart: string | null): Promise<BoardEntry[]> {
    const users = await this.listPublicUsers();
    return users.map((user) => this.boardEntry(user, windowStart));
  }

  async getPublicEntry(login: string, viewerId: string | null): Promise<PublicEntry | null> {
    const user = await this.getUserByLogin(login);
    if (!isPubliclyListed(user)) return null;
    return { ...this.boardEntry(user, null), endorsedByViewer: this.endorsements.has(`${viewerId}|${user.id}`) };
  }

  async getAccount(userId: string): Promise<AccountRecord | null> {
    const user = await this.getUserById(userId);
    if (!user) return null;
    const { stats, endorsements } = this.boardEntry(user, null);
    const emails = [...this.emails.values()].filter((row) => row.userId === userId);
    emails.sort((a, b) => (a.verifiedAt < b.verifiedAt ? 1 : -1));
    const endorsed = [...this.endorsements.values()]
      .filter((row) => row.endorserId === userId)
      .map((row) => this.users.get(row.endorseeId)?.login)
      .filter((login): login is string => Boolean(login))
      .sort((a, b) => a.localeCompare(b));
    return { user, stats, endorsements, email: emails[0]?.email ?? null, endorsed };
  }

  private boardEntry(user: UserRecord, windowStart: string | null): BoardEntry {
    const stats = this.stats.get(user.id);
    const baseline = windowStart ? selectBaseline(this.snapshots.filter((row) => row.userId === user.id), windowStart) : null;
    return {
      user,
      stats: stats ? clone(stats) : null,
      endorsements: [...this.endorsements.values()].filter((row) => row.endorseeId === user.id).length,
      baseline: baseline ? clone(baseline) : null,
    };
  }

  async listUsersDueForRefresh(today: string, limit: number): Promise<UserRecord[]> {
    return this.dueUsers(today).slice(0, Math.max(0, limit)).map((user) => clone(user));
  }

  async countUsersDueForRefresh(today: string): Promise<number> {
    return this.dueUsers(today).length;
  }

  private dueUsers(today: string): UserRecord[] {
    const start = startOfUtcDay(today);
    return [...this.users.values()]
      .filter((user) => {
        if (!isPubliclyListed(user)) return false;
        const fetchedAt = this.stats.get(user.id)?.fetchedAt;
        return !fetchedAt || fetchedAt < start;
      })
      .sort((a, b) => {
        const left = this.stats.get(a.id)?.fetchedAt ?? "";
        const right = this.stats.get(b.id)?.fetchedAt ?? "";
        if (left !== right) return left < right ? -1 : 1;
        return a.login.localeCompare(b.login);
      });
  }

  async setProfile(userId: string, facultySlug: string, programSlug: string, now: Date): Promise<UserRecord> {
    return this.updateProfile(userId, { facultySlug, programSlug }, now);
  }

  async updateProfile(userId: string, patch: ProfilePatch, now: Date): Promise<UserRecord> {
    const user = this.users.get(userId);
    if (!user) throw new StoreError("not_found");
    if (patch.facultySlug !== undefined) user.facultySlug = patch.facultySlug;
    if (patch.programSlug !== undefined) user.programSlug = patch.programSlug;
    if (patch.secondaryFacultySlug !== undefined) user.secondaryFacultySlug = patch.secondaryFacultySlug;
    if (patch.secondaryProgramSlug !== undefined) user.secondaryProgramSlug = patch.secondaryProgramSlug;
    if (patch.fullName !== undefined) user.fullName = patch.fullName;
    if (patch.alias !== undefined) user.alias = patch.alias;
    if (patch.displayPreference !== undefined) user.displayPreference = patch.displayPreference;
    if (patch.xUrl !== undefined) user.xUrl = patch.xUrl;
    if (patch.linkedinUrl !== undefined) user.linkedinUrl = patch.linkedinUrl;
    if (patch.websiteUrl !== undefined) user.websiteUrl = patch.websiteUrl;
    if (patch.customAvatarUrl !== undefined) user.customAvatarUrl = patch.customAvatarUrl;
    user.updatedAt = now.toISOString();
    return clone(user);
  }

  async completeOnboarding(userId: string, now: Date): Promise<UserRecord> {
    const user = this.users.get(userId);
    if (!user) throw new StoreError("not_found");
    if (!user.verifiedAt || !user.facultySlug || !user.programSlug) throw new StoreError("not_found");
    const stamp = now.toISOString();
    if (!user.onboardingCompletedAt) user.onboardingCompletedAt = stamp;
    user.updatedAt = stamp;
    return clone(user);
  }

  async markVerified(userId: string, email: string, source: "github" | "code", now: Date): Promise<UserRecord> {
    const user = this.users.get(userId);
    if (!user) throw new StoreError("not_found");
    const normalized = email.trim().toLowerCase();
    if (!isUwoEmail(normalized)) throw new StoreError("bad_email");
    const existing = this.emails.get(normalized);
    if (existing && existing.userId !== userId) throw new StoreError("conflict");
    const stamp = now.toISOString();
    if (!existing) {
      this.emails.set(normalized, { userId, email: normalized, source, verifiedAt: stamp });
    }
    if (!user.verifiedAt) user.verifiedAt = stamp;
    user.updatedAt = stamp;
    return clone(user);
  }

  async getVerifiedEmail(email: string): Promise<VerifiedEmailRecord | null> {
    const row = this.emails.get(email.trim().toLowerCase());
    return row ? clone(row) : null;
  }

  async countCodesSince(userId: string, sinceIso: string): Promise<number> {
    return this.codes.filter((code) => code.userId === userId && code.createdAt >= sinceIso).length;
  }

  async insertVerificationCode(input: {
    userId: string;
    email: string;
    codeHash: string;
    expiresAt: string;
    now: Date;
  }): Promise<void> {
    const stamp = input.now.toISOString();
    for (const code of this.codes) {
      if (code.userId === input.userId && !code.consumedAt) code.consumedAt = stamp;
    }
    this.codes.push({
      id: randomUUID(),
      userId: input.userId,
      email: input.email.toLowerCase(),
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      attempts: 0,
      consumedAt: null,
      createdAt: stamp,
    });
  }

  async attemptVerification(input: {
    userId: string;
    email: string;
    codeHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<CodeStatus> {
    const open = [...this.codes].reverse().find((code) => code.userId === input.userId && !code.consumedAt) ?? null;
    const judgment = judgeVerificationCode({
      open: open
        ? { email: open.email, codeHash: open.codeHash, expiresAt: open.expiresAt, attempts: open.attempts }
        : null,
      email: input.email.toLowerCase(),
      codeHash: input.codeHash,
      now: input.now,
      maxAttempts: input.maxAttempts,
    });
    if (!open) return judgment.status;
    open.attempts = judgment.attempts;
    if (judgment.consume) open.consumedAt = input.now.toISOString();
    return judgment.status;
  }

  async toggleEndorsement(endorserId: string, endorseeId: string, now: Date): Promise<{ endorsed: boolean; count: number }> {
    if (endorserId === endorseeId) throw new StoreError("self");
    const key = `${endorserId}|${endorseeId}`;
    if (this.endorsements.has(key)) {
      this.endorsements.delete(key);
    } else {
      this.endorsements.set(key, { endorserId, endorseeId, createdAt: now.toISOString() });
    }
    let count = 0;
    for (const row of this.endorsements.values()) {
      if (row.endorseeId === endorseeId) count += 1;
    }
    return { endorsed: this.endorsements.has(key), count };
  }

  async endorsementCounts(userIds: readonly string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const id of userIds) counts.set(id, 0);
    for (const row of this.endorsements.values()) {
      if (counts.has(row.endorseeId)) counts.set(row.endorseeId, (counts.get(row.endorseeId) ?? 0) + 1);
    }
    return counts;
  }

  async getGithubStats(userId: string): Promise<GithubStatsRecord | null> {
    const stats = this.stats.get(userId);
    return stats ? clone(stats) : null;
  }

  async saveGithubSuccess(stats: GithubStatsRecord): Promise<void> {
    this.stats.set(stats.userId, clone({ ...stats, hasSuccessfulFetch: true, fetchError: null }));
  }

  async markRefreshFailed(userId: string, fetchedAt: string, message: string): Promise<void> {
    const existing = this.stats.get(userId);
    this.stats.set(userId, {
      userId,
      stars: existing?.stars ?? 0,
      mergedPrs: existing?.mergedPrs ?? 0,
      commits: existing?.commits ?? 0,
      starsCapped: existing?.starsCapped ?? false,
      mergedPrsCapped: existing?.mergedPrsCapped ?? false,
      commitsCapped: existing?.commitsCapped ?? false,
      hasSuccessfulFetch: existing?.hasSuccessfulFetch ?? false,
      fetchedAt,
      fetchError: message,
    });
  }

  async upsertSnapshot(snapshot: SnapshotRecord): Promise<void> {
    const index = this.snapshots.findIndex(
      (row) => row.userId === snapshot.userId && row.capturedOn === snapshot.capturedOn,
    );
    if (index >= 0) this.snapshots[index] = clone(snapshot);
    else this.snapshots.push(clone(snapshot));
  }

  async listSnapshots(userId: string): Promise<SnapshotRecord[]> {
    return this.snapshots
      .filter((row) => row.userId === userId)
      .sort((a, b) => a.capturedOn.localeCompare(b.capturedOn))
      .map((row) => clone(row));
  }

  async recordRefresh(stats: GithubStatsRecord, snapshot: SnapshotRecord): Promise<void> {
    await this.saveGithubSuccess(stats);
    await this.upsertSnapshot(snapshot);
  }

  async createBattle(input: { voterId: string; leftUserId: string; rightUserId: string; now: Date }): Promise<BattleRecord> {
    if (
      input.leftUserId === input.rightUserId ||
      input.voterId === input.leftUserId ||
      input.voterId === input.rightUserId
    ) {
      throw new StoreError("bad_battle");
    }
    const battle: BattleRecord = {
      id: randomUUID(),
      voterId: input.voterId,
      leftUserId: input.leftUserId,
      rightUserId: input.rightUserId,
      createdAt: input.now.toISOString(),
    };
    this.battles.set(battle.id, battle);
    return clone(battle);
  }

  async getBattle(id: string): Promise<BattleRecord | null> {
    const battle = this.battles.get(id);
    return battle ? clone(battle) : null;
  }

  async votedPairOnDay(voterId: string, leftUserId: string, rightUserId: string, day: string): Promise<boolean> {
    const key = pairKey(leftUserId, rightUserId);
    return this.votes.some((vote) => vote.voterId === voterId && vote.pairKey === key && vote.voteDay === day);
  }

  async applyVote(input: {
    battleId: string;
    voterId: string;
    winnerId: string;
    day: string;
    now: Date;
    nextElo: (left: UserRecord, right: UserRecord) => { left: number; right: number };
  }): Promise<{ leftElo: number; rightElo: number }> {
    const battle = this.battles.get(input.battleId);
    if (!battle) throw new StoreError("not_found");
    if (battle.voterId !== input.voterId) throw new StoreError("not_voter");
    if (input.winnerId !== battle.leftUserId && input.winnerId !== battle.rightUserId) throw new StoreError("bad_winner");
    if (this.votes.some((vote) => vote.battleId === battle.id && vote.voterId === input.voterId)) {
      throw new StoreError("already_voted");
    }
    const key = pairKey(battle.leftUserId, battle.rightUserId);
    if (this.votes.some((vote) => vote.voterId === input.voterId && vote.pairKey === key && vote.voteDay === input.day)) {
      throw new StoreError("pair_already_voted");
    }
    const left = this.users.get(battle.leftUserId);
    const right = this.users.get(battle.rightUserId);
    if (!left || !right) throw new StoreError("not_found");
    const next = input.nextElo(clone(left), clone(right));
    const stamp = input.now.toISOString();
    left.elo = next.left;
    right.elo = next.right;
    left.updatedAt = stamp;
    right.updatedAt = stamp;
    this.votes.push({
      battleId: battle.id,
      voterId: input.voterId,
      winnerId: input.winnerId,
      pairKey: key,
      voteDay: input.day,
      createdAt: stamp,
    });
    return { leftElo: next.left, rightElo: next.right };
  }

  async acquireJobLock(name: string, until: Date, now: Date): Promise<boolean> {
    const current = this.locks.get(name);
    if (current && current > now.toISOString()) return false;
    this.locks.set(name, until.toISOString());
    return true;
  }

  async releaseJobLock(name: string, now: Date): Promise<void> {
    this.locks.set(name, now.toISOString());
  }
}
