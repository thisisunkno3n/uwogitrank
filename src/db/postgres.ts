import postgres from "postgres";
import { judgeVerificationCode, type CodeStatus } from "@/domain/codes";
import { isUwoEmail } from "@/domain/emailAddress";
import { startOfUtcDay } from "@/domain/dates";
import { isGitHubLogin } from "@/domain/login";
import { pairKey } from "@/domain/pair";
import { isUniqueViolation, StoreError } from "@/db/errors";
import type {
  AccountRecord,
  BattleRecord,
  BoardEntry,
  DisplayPreference,
  GithubIdentityInput,
  GithubStatsRecord,
  ProfilePatch,
  PublicEntry,
  SnapshotRecord,
  Store,
  UserRecord,
  VerifiedEmailRecord,
} from "@/db/types";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;

interface UserRow {
  id: string;
  github_id: string | number;
  login: string;
  display_name: string | null;
  avatar_url: string | null;
  html_url: string | null;
  faculty_slug: string | null;
  program_slug: string | null;
  secondary_faculty_slug?: string | null;
  secondary_program_slug?: string | null;
  full_name?: string | null;
  alias?: string | null;
  display_preference?: string | null;
  x_url?: string | null;
  linkedin_url?: string | null;
  website_url?: string | null;
  custom_avatar_url?: string | null;
  onboarding_completed_at?: Date | string | null;
  elo: number;
  verified_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface EmailRow {
  email: string;
  user_id: string;
  source: "github" | "code";
  verified_at: Date | string;
}

interface CodeRow {
  id: string;
  user_id: string;
  email: string;
  code_hash: string;
  expires_at: Date | string;
  attempts: number;
  consumed_at: Date | string | null;
  created_at: Date | string;
}

interface StatsRow {
  user_id: string;
  stars: number;
  merged_prs: number;
  commits: number;
  stars_capped: boolean;
  merged_prs_capped: boolean;
  commits_capped: boolean;
  has_successful_fetch: boolean;
  fetched_at: Date | string | null;
  fetch_error: string | null;
}

interface SnapshotRow {
  user_id: string;
  captured_on: Date | string;
  stars: number;
  merged_prs: number;
  commits: number;
  endorsements: number;
  elo: number;
  rank_score: number;
}

interface BoardRow extends UserRow {
  stats: StatsRow | null;
  baseline?: SnapshotRow | null;
  endorsements: number;
}

const PROFILE_COLUMNS: Record<keyof ProfilePatch, string> = {
  facultySlug: "faculty_slug",
  programSlug: "program_slug",
  secondaryFacultySlug: "secondary_faculty_slug",
  secondaryProgramSlug: "secondary_program_slug",
  fullName: "full_name",
  alias: "alias",
  displayPreference: "display_preference",
  xUrl: "x_url",
  linkedinUrl: "linkedin_url",
  websiteUrl: "website_url",
  customAvatarUrl: "custom_avatar_url",
};

interface BattleRow {
  id: string;
  voter_id: string;
  left_user_id: string;
  right_user_id: string;
  created_at: Date | string;
}

function asIso(value: Date | string | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function asDateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function asPreference(value: string | null | undefined): DisplayPreference {
  return value === "alias" ? "alias" : "name";
}

function mapUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    githubId: Number(row.github_id),
    login: row.login,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    htmlUrl: row.html_url,
    facultySlug: row.faculty_slug,
    programSlug: row.program_slug,
    secondaryFacultySlug: row.secondary_faculty_slug ?? null,
    secondaryProgramSlug: row.secondary_program_slug ?? null,
    fullName: row.full_name ?? null,
    alias: row.alias ?? null,
    displayPreference: asPreference(row.display_preference),
    xUrl: row.x_url ?? null,
    linkedinUrl: row.linkedin_url ?? null,
    websiteUrl: row.website_url ?? null,
    customAvatarUrl: row.custom_avatar_url ?? null,
    onboardingCompletedAt: asIso(row.onboarding_completed_at ?? null),
    elo: Number(row.elo),
    verifiedAt: asIso(row.verified_at),
    createdAt: asIso(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: asIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function mapEmail(row: EmailRow): VerifiedEmailRecord {
  return {
    userId: row.user_id,
    email: row.email,
    source: row.source,
    verifiedAt: asIso(row.verified_at) ?? new Date(0).toISOString(),
  };
}

function mapStats(row: StatsRow): GithubStatsRecord {
  return {
    userId: row.user_id,
    stars: row.stars,
    mergedPrs: row.merged_prs,
    commits: row.commits,
    starsCapped: row.stars_capped,
    mergedPrsCapped: row.merged_prs_capped,
    commitsCapped: row.commits_capped,
    hasSuccessfulFetch: row.has_successful_fetch,
    fetchedAt: asIso(row.fetched_at),
    fetchError: row.fetch_error,
  };
}

function mapSnapshot(row: SnapshotRow): SnapshotRecord {
  return {
    userId: row.user_id,
    capturedOn: asDateOnly(row.captured_on),
    stars: row.stars,
    mergedPrs: row.merged_prs,
    commits: row.commits,
    endorsements: row.endorsements,
    elo: row.elo,
    rankScore: Number(row.rank_score),
  };
}

function mapBoardEntry(row: BoardRow): BoardEntry {
  return {
    user: mapUser(row),
    stats: row.stats ? mapStats(row.stats) : null,
    endorsements: Number(row.endorsements),
    baseline: row.baseline ? mapSnapshot(row.baseline) : null,
  };
}

function mapBattle(row: BattleRow): BattleRecord {
  return {
    id: row.id,
    voterId: row.voter_id,
    leftUserId: row.left_user_id,
    rightUserId: row.right_user_id,
    createdAt: asIso(row.created_at) ?? new Date(0).toISOString(),
  };
}

function constraintName(error: unknown): string {
  if (typeof error === "object" && error !== null && "constraint_name" in error) {
    const name = (error as { constraint_name: unknown }).constraint_name;
    return typeof name === "string" ? name : "";
  }
  return "";
}

async function writeStats(tx: Tx, stats: GithubStatsRecord): Promise<void> {
  await tx`
    insert into github_stats (
      user_id, stars, merged_prs, commits,
      stars_capped, merged_prs_capped, commits_capped,
      has_successful_fetch, fetched_at, fetch_error
    ) values (
      ${stats.userId}::uuid,
      ${stats.stars},
      ${stats.mergedPrs},
      ${stats.commits},
      ${stats.starsCapped},
      ${stats.mergedPrsCapped},
      ${stats.commitsCapped},
      true,
      ${stats.fetchedAt}::timestamptz,
      null
    )
    on conflict (user_id) do update set
      stars = excluded.stars,
      merged_prs = excluded.merged_prs,
      commits = excluded.commits,
      stars_capped = excluded.stars_capped,
      merged_prs_capped = excluded.merged_prs_capped,
      commits_capped = excluded.commits_capped,
      has_successful_fetch = true,
      fetched_at = excluded.fetched_at,
      fetch_error = null
  `;
}

async function writeSnapshot(tx: Tx, snapshot: SnapshotRecord): Promise<void> {
  await tx`
    insert into stat_snapshots (
      user_id, captured_on, stars, merged_prs, commits, endorsements, elo, rank_score
    ) values (
      ${snapshot.userId}::uuid,
      ${snapshot.capturedOn}::date,
      ${snapshot.stars},
      ${snapshot.mergedPrs},
      ${snapshot.commits},
      ${snapshot.endorsements},
      ${snapshot.elo},
      ${snapshot.rankScore}
    )
    on conflict (user_id, captured_on) do update set
      stars = excluded.stars,
      merged_prs = excluded.merged_prs,
      commits = excluded.commits,
      endorsements = excluded.endorsements,
      elo = excluded.elo,
      rank_score = excluded.rank_score
  `;
}

export class PostgresStore implements Store {
  constructor(private readonly sql: Sql) {}

  async upsertGitHubUser(input: GithubIdentityInput, _now: Date): Promise<UserRecord> {
    if (!isGitHubLogin(input.login)) throw new StoreError("bad_login");
    try {
      const [row] = await this.sql<UserRow[]>`
        insert into users (github_id, login, display_name, avatar_url, html_url)
        values (${input.githubId}, ${input.login}, ${input.displayName}, ${input.avatarUrl}, ${input.htmlUrl})
        on conflict (github_id) do update set
          login = excluded.login,
          display_name = excluded.display_name,
          avatar_url = excluded.avatar_url,
          html_url = excluded.html_url,
          updated_at = now()
        returning *
      `;
      if (!row) throw new StoreError("not_found");
      return mapUser(row);
    } catch (error) {
      if (error instanceof StoreError) throw error;
      if (isUniqueViolation(error)) throw new StoreError("conflict");
      throw error;
    }
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const [row] = await this.sql<UserRow[]>`select * from users where id = ${id}::uuid`;
    return row ? mapUser(row) : null;
  }

  async getUserByLogin(login: string): Promise<UserRecord | null> {
    const [row] = await this.sql<UserRow[]>`select * from users where lower(login) = ${login.toLowerCase()}`;
    return row ? mapUser(row) : null;
  }

  async listVerifiedUsers(): Promise<UserRecord[]> {
    const rows = await this.sql<UserRow[]>`
      select * from users where verified_at is not null order by lower(login) asc
    `;
    return rows.map(mapUser);
  }

  async listPublicUsers(): Promise<UserRecord[]> {
    const rows = await this.sql<UserRow[]>`
      select * from users
      where verified_at is not null
        and onboarding_completed_at is not null
        and faculty_slug is not null
        and program_slug is not null
      order by lower(login) asc
    `;
    return rows.map(mapUser);
  }

  async listBoardEntries(windowStart: string | null): Promise<BoardEntry[]> {
    // The newest snapshot on or before the window start, else the student's first one.
    // Each branch reads one row through the (user_id, captured_on) primary key.
    const baseline = windowStart
      ? this.sql`(
          select to_jsonb(s) from (
            (select * from stat_snapshots
              where user_id = u.id and captured_on <= ${windowStart}::date
              order by captured_on desc limit 1)
            union all
            (select * from stat_snapshots
              where user_id = u.id and captured_on > ${windowStart}::date
              order by captured_on asc limit 1)
          ) s
          order by s.captured_on asc limit 1
        )`
      : this.sql`null::jsonb`;
    const rows = await this.sql<BoardRow[]>`
      select u.*, to_jsonb(g) as stats, coalesce(e.count, 0) as endorsements, ${baseline} as baseline
      from users u
      left join github_stats g on g.user_id = u.id
      left join (
        select endorsee_id, count(*)::int as count from endorsements group by endorsee_id
      ) e on e.endorsee_id = u.id
      where u.verified_at is not null
        and u.onboarding_completed_at is not null
        and u.faculty_slug is not null
        and u.program_slug is not null
    `;
    return rows.map(mapBoardEntry);
  }

  async getPublicEntry(login: string, viewerId: string | null): Promise<PublicEntry | null> {
    const [row] = await this.sql<(BoardRow & { endorsed_by_viewer: boolean })[]>`
      select u.*, to_jsonb(g) as stats,
        (select count(*)::int from endorsements where endorsee_id = u.id) as endorsements,
        exists (
          select 1 from endorsements where endorser_id = ${viewerId}::uuid and endorsee_id = u.id
        ) as endorsed_by_viewer
      from users u
      left join github_stats g on g.user_id = u.id
      where lower(u.login) = ${login.toLowerCase()}
        and u.verified_at is not null
        and u.onboarding_completed_at is not null
        and u.faculty_slug is not null
        and u.program_slug is not null
    `;
    return row ? { ...mapBoardEntry(row), endorsedByViewer: row.endorsed_by_viewer } : null;
  }

  async getAccount(userId: string): Promise<AccountRecord | null> {
    const [row] = await this.sql<(BoardRow & { email: string | null; endorsed: string[] })[]>`
      select u.*, to_jsonb(g) as stats,
        (select email from verified_emails where user_id = u.id order by verified_at desc limit 1) as email,
        (select count(*)::int from endorsements where endorsee_id = u.id) as endorsements,
        (
          select coalesce(jsonb_agg(t.login order by lower(t.login)), '[]'::jsonb)
          from endorsements e join users t on t.id = e.endorsee_id
          where e.endorser_id = u.id
        ) as endorsed
      from users u
      left join github_stats g on g.user_id = u.id
      where u.id = ${userId}::uuid
    `;
    if (!row) return null;
    const { user, stats, endorsements } = mapBoardEntry(row);
    return { user, stats, endorsements, email: row.email, endorsed: row.endorsed };
  }

  async listUsersDueForRefresh(today: string, limit: number): Promise<UserRecord[]> {
    const start = startOfUtcDay(today);
    const rows = await this.sql<UserRow[]>`
      select u.*
      from users u
      left join github_stats g on g.user_id = u.id
      where u.verified_at is not null
        and u.onboarding_completed_at is not null
        and u.faculty_slug is not null
        and u.program_slug is not null
        and (g.fetched_at is null or g.fetched_at < ${start}::timestamptz)
      order by g.fetched_at asc nulls first, lower(u.login) asc
      limit ${Math.max(0, limit)}
    `;
    return rows.map(mapUser);
  }

  async countUsersDueForRefresh(today: string): Promise<number> {
    const start = startOfUtcDay(today);
    const [row] = await this.sql<{ count: number }[]>`
      select count(*)::int as count
      from users u
      left join github_stats g on g.user_id = u.id
      where u.verified_at is not null
        and u.onboarding_completed_at is not null
        and u.faculty_slug is not null
        and u.program_slug is not null
        and (g.fetched_at is null or g.fetched_at < ${start}::timestamptz)
    `;
    return Number(row?.count ?? 0);
  }

  async setProfile(userId: string, facultySlug: string, programSlug: string, now: Date): Promise<UserRecord> {
    return this.updateProfile(userId, { facultySlug, programSlug }, now);
  }

  async updateProfile(userId: string, patch: ProfilePatch, now: Date): Promise<UserRecord> {
    const columns: Record<string, string | null> = { updated_at: now.toISOString() };
    for (const [field, column] of Object.entries(PROFILE_COLUMNS) as [keyof ProfilePatch, string][]) {
      const value = patch[field];
      if (value !== undefined) columns[column] = value;
    }
    const [row] = await this.sql<UserRow[]>`
      update users set ${this.sql(columns)} where id = ${userId}::uuid returning *
    `;
    if (!row) throw new StoreError("not_found");
    return mapUser(row);
  }

  async completeOnboarding(userId: string, now: Date): Promise<UserRecord> {
    const stamp = now.toISOString();
    const [row] = await this.sql<UserRow[]>`
      update users
      set onboarding_completed_at = coalesce(onboarding_completed_at, ${stamp}::timestamptz),
          updated_at = ${stamp}::timestamptz
      where id = ${userId}::uuid
        and verified_at is not null
        and faculty_slug is not null
        and program_slug is not null
      returning *
    `;
    if (!row) throw new StoreError("not_found");
    return mapUser(row);
  }

  async markVerified(userId: string, email: string, source: "github" | "code", now: Date): Promise<UserRecord> {
    const normalized = email.trim().toLowerCase();
    if (!isUwoEmail(normalized)) throw new StoreError("bad_email");
    try {
      return await this.sql.begin(async (tx) => {
        const [userRow] = await tx<UserRow[]>`select * from users where id = ${userId}::uuid for update`;
        if (!userRow) throw new StoreError("not_found");
        const [taken] = await tx<{ user_id: string }[]>`
          select user_id from verified_emails where email = ${normalized}
        `;
        if (taken && taken.user_id !== userId) throw new StoreError("conflict");
        const stamp = now.toISOString();
        if (!taken) {
          await tx`
            insert into verified_emails (email, user_id, source, verified_at)
            values (${normalized}, ${userId}::uuid, ${source}, ${stamp}::timestamptz)
          `;
        }
        const [updated] = await tx<UserRow[]>`
          update users
          set verified_at = coalesce(verified_at, ${stamp}::timestamptz),
              updated_at = ${stamp}::timestamptz
          where id = ${userId}::uuid
          returning *
        `;
        if (!updated) throw new StoreError("not_found");
        return mapUser(updated);
      });
    } catch (error) {
      if (error instanceof StoreError) throw error;
      if (isUniqueViolation(error)) throw new StoreError("conflict");
      throw error;
    }
  }

  async getVerifiedEmail(email: string): Promise<VerifiedEmailRecord | null> {
    const [row] = await this.sql<EmailRow[]>`
      select * from verified_emails where email = ${email.trim().toLowerCase()}
    `;
    return row ? mapEmail(row) : null;
  }

  async countCodesSince(userId: string, sinceIso: string): Promise<number> {
    const [row] = await this.sql<{ count: number }[]>`
      select count(*)::int as count
      from verification_codes
      where user_id = ${userId}::uuid and created_at >= ${sinceIso}::timestamptz
    `;
    return Number(row?.count ?? 0);
  }

  async insertVerificationCode(input: {
    userId: string;
    email: string;
    codeHash: string;
    expiresAt: string;
    now: Date;
  }): Promise<void> {
    const stamp = input.now.toISOString();
    await this.sql.begin(async (tx) => {
      await tx`
        update verification_codes
        set consumed_at = ${stamp}::timestamptz
        where user_id = ${input.userId}::uuid and consumed_at is null
      `;
      await tx`
        insert into verification_codes (user_id, email, code_hash, expires_at, created_at)
        values (
          ${input.userId}::uuid,
          ${input.email.toLowerCase()},
          ${input.codeHash},
          ${input.expiresAt}::timestamptz,
          ${stamp}::timestamptz
        )
      `;
    });
  }

  async attemptVerification(input: {
    userId: string;
    email: string;
    codeHash: string;
    now: Date;
    maxAttempts: number;
  }): Promise<CodeStatus> {
    return this.sql.begin(async (tx) => {
      const [row] = await tx<CodeRow[]>`
        select * from verification_codes
        where user_id = ${input.userId}::uuid and consumed_at is null
        order by created_at desc
        limit 1
        for update
      `;
      const judgment = judgeVerificationCode({
        open: row
          ? {
              email: row.email,
              codeHash: row.code_hash,
              expiresAt: asIso(row.expires_at) ?? input.now.toISOString(),
              attempts: row.attempts,
            }
          : null,
        email: input.email.toLowerCase(),
        codeHash: input.codeHash,
        now: input.now,
        maxAttempts: input.maxAttempts,
      });
      if (!row) return judgment.status;
      if (judgment.consume) {
        await tx`
          update verification_codes
          set attempts = ${judgment.attempts}, consumed_at = ${input.now.toISOString()}::timestamptz
          where id = ${row.id}::uuid
        `;
      } else if (judgment.attempts !== row.attempts) {
        await tx`update verification_codes set attempts = ${judgment.attempts} where id = ${row.id}::uuid`;
      }
      return judgment.status;
    });
  }

  async toggleEndorsement(endorserId: string, endorseeId: string, now: Date): Promise<{ endorsed: boolean; count: number }> {
    if (endorserId === endorseeId) throw new StoreError("self");
    return this.sql.begin(async (tx) => {
      const [existing] = await tx<{ endorser_id: string }[]>`
        select endorser_id from endorsements
        where endorser_id = ${endorserId}::uuid and endorsee_id = ${endorseeId}::uuid
        for update
      `;
      if (existing) {
        await tx`
          delete from endorsements
          where endorser_id = ${endorserId}::uuid and endorsee_id = ${endorseeId}::uuid
        `;
      } else {
        await tx`
          insert into endorsements (endorser_id, endorsee_id, created_at)
          values (${endorserId}::uuid, ${endorseeId}::uuid, ${now.toISOString()}::timestamptz)
        `;
      }
      const [countRow] = await tx<{ count: number }[]>`
        select count(*)::int as count from endorsements where endorsee_id = ${endorseeId}::uuid
      `;
      return { endorsed: !existing, count: Number(countRow?.count ?? 0) };
    });
  }

  async endorsementCounts(userIds: readonly string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const id of userIds) counts.set(id, 0);
    if (userIds.length === 0) return counts;
    const rows = await this.sql<{ endorsee_id: string; count: number }[]>`
      select endorsee_id, count(*)::int as count
      from endorsements
      where endorsee_id::text in ${this.sql([...userIds])}
      group by endorsee_id
    `;
    for (const row of rows) counts.set(row.endorsee_id, Number(row.count));
    return counts;
  }

  async getGithubStats(userId: string): Promise<GithubStatsRecord | null> {
    const [row] = await this.sql<StatsRow[]>`select * from github_stats where user_id = ${userId}::uuid`;
    return row ? mapStats(row) : null;
  }

  async saveGithubSuccess(stats: GithubStatsRecord): Promise<void> {
    await this.sql.begin(async (tx) => {
      await writeStats(tx, stats);
    });
  }

  async markRefreshFailed(userId: string, fetchedAt: string, message: string): Promise<void> {
    await this.sql`
      insert into github_stats (user_id, fetched_at, fetch_error)
      values (${userId}::uuid, ${fetchedAt}::timestamptz, ${message})
      on conflict (user_id) do update set
        fetched_at = excluded.fetched_at,
        fetch_error = excluded.fetch_error
    `;
  }

  async upsertSnapshot(snapshot: SnapshotRecord): Promise<void> {
    await this.sql.begin(async (tx) => {
      await writeSnapshot(tx, snapshot);
    });
  }

  async listSnapshots(userId: string): Promise<SnapshotRecord[]> {
    const rows = await this.sql<SnapshotRow[]>`
      select * from stat_snapshots where user_id = ${userId}::uuid order by captured_on asc
    `;
    return rows.map(mapSnapshot);
  }

  async recordRefresh(stats: GithubStatsRecord, snapshot: SnapshotRecord): Promise<void> {
    await this.sql.begin(async (tx) => {
      await writeStats(tx, stats);
      await writeSnapshot(tx, snapshot);
    });
  }

  async createBattle(input: { voterId: string; leftUserId: string; rightUserId: string; now: Date }): Promise<BattleRecord> {
    if (
      input.leftUserId === input.rightUserId ||
      input.voterId === input.leftUserId ||
      input.voterId === input.rightUserId
    ) {
      throw new StoreError("bad_battle");
    }
    const [row] = await this.sql<BattleRow[]>`
      insert into battles (voter_id, left_user_id, right_user_id, created_at)
      values (
        ${input.voterId}::uuid,
        ${input.leftUserId}::uuid,
        ${input.rightUserId}::uuid,
        ${input.now.toISOString()}::timestamptz
      )
      returning *
    `;
    if (!row) throw new StoreError("not_found");
    return mapBattle(row);
  }

  async getBattle(id: string): Promise<BattleRecord | null> {
    const [row] = await this.sql<BattleRow[]>`select * from battles where id = ${id}::uuid`;
    return row ? mapBattle(row) : null;
  }

  async votedPairOnDay(voterId: string, leftUserId: string, rightUserId: string, day: string): Promise<boolean> {
    const [row] = await this.sql<{ one: number }[]>`
      select 1 as one from battle_votes
      where voter_id = ${voterId}::uuid
        and pair_key = ${pairKey(leftUserId, rightUserId)}
        and vote_day = ${day}::date
    `;
    return Boolean(row);
  }

  async applyVote(input: {
    battleId: string;
    voterId: string;
    winnerId: string;
    day: string;
    now: Date;
    nextElo: (left: UserRecord, right: UserRecord) => { left: number; right: number };
  }): Promise<{ leftElo: number; rightElo: number }> {
    try {
      return await this.sql.begin(async (tx) => {
        const [battleRow] = await tx<BattleRow[]>`select * from battles where id = ${input.battleId}::uuid for update`;
        if (!battleRow) throw new StoreError("not_found");
        const battle = mapBattle(battleRow);
        if (battle.voterId !== input.voterId) throw new StoreError("not_voter");
        if (input.winnerId !== battle.leftUserId && input.winnerId !== battle.rightUserId) {
          throw new StoreError("bad_winner");
        }
        const [existing] = await tx<{ one: number }[]>`
          select 1 as one from battle_votes where battle_id = ${battle.id}::uuid and voter_id = ${input.voterId}::uuid
        `;
        if (existing) throw new StoreError("already_voted");
        const key = pairKey(battle.leftUserId, battle.rightUserId);
        const [pairVote] = await tx<{ one: number }[]>`
          select 1 as one from battle_votes
          where voter_id = ${input.voterId}::uuid and pair_key = ${key} and vote_day = ${input.day}::date
        `;
        if (pairVote) throw new StoreError("pair_already_voted");
        const first = battle.leftUserId < battle.rightUserId ? battle.leftUserId : battle.rightUserId;
        const second = battle.leftUserId < battle.rightUserId ? battle.rightUserId : battle.leftUserId;
        await tx`select id from users where id = ${first}::uuid for update`;
        await tx`select id from users where id = ${second}::uuid for update`;
        const [leftRow] = await tx<UserRow[]>`select * from users where id = ${battle.leftUserId}::uuid`;
        const [rightRow] = await tx<UserRow[]>`select * from users where id = ${battle.rightUserId}::uuid`;
        if (!leftRow || !rightRow) throw new StoreError("not_found");
        const next = input.nextElo(mapUser(leftRow), mapUser(rightRow));
        const stamp = input.now.toISOString();
        await tx`update users set elo = ${next.left}, updated_at = ${stamp}::timestamptz where id = ${leftRow.id}::uuid`;
        await tx`update users set elo = ${next.right}, updated_at = ${stamp}::timestamptz where id = ${rightRow.id}::uuid`;
        await tx`
          insert into battle_votes (battle_id, voter_id, winner_id, pair_key, vote_day, created_at)
          values (
            ${battle.id}::uuid,
            ${input.voterId}::uuid,
            ${input.winnerId}::uuid,
            ${key},
            ${input.day}::date,
            ${stamp}::timestamptz
          )
        `;
        return { leftElo: next.left, rightElo: next.right };
      });
    } catch (error) {
      if (error instanceof StoreError) throw error;
      if (isUniqueViolation(error)) {
        if (constraintName(error).includes("pair")) throw new StoreError("pair_already_voted");
        throw new StoreError("already_voted");
      }
      throw error;
    }
  }

  async acquireJobLock(name: string, until: Date, now: Date): Promise<boolean> {
    const rows = await this.sql<{ name: string }[]>`
      insert into job_locks (name, locked_until)
      values (${name}, ${until.toISOString()}::timestamptz)
      on conflict (name) do update
        set locked_until = excluded.locked_until
        where job_locks.locked_until < ${now.toISOString()}::timestamptz
      returning name
    `;
    return rows.length > 0;
  }

  async releaseJobLock(name: string, now: Date): Promise<void> {
    await this.sql`
      update job_locks set locked_until = ${now.toISOString()}::timestamptz where name = ${name}
    `;
  }
}
