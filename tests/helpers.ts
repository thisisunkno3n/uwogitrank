import { issueSession, SESSION_COOKIE } from "@/auth/tokens";
import { readConfig, type AppConfig } from "@/config";
import { MemoryStore } from "@/db/memory";
import type { GithubStatsRecord, SnapshotRecord, UserRecord } from "@/db/types";
import { rankScore } from "@/domain/score";
import { MemoryVerificationCodeSink } from "@/email/sink";
import { UnconfiguredEmailSender } from "@/email/sender";
import type { AppDeps } from "@/server/deps";
import { directCache, type PublicCache } from "@/server/publicCache";

let githubId = 1000;

export const NOW = new Date("2026-12-12T15:00:00.000Z");

export function testConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  return readConfig({
    NODE_ENV: "test",
    SESSION_SECRET: "test-session-secret",
    CODE_PEPPER: "test-code-pepper",
    CRON_SECRET: "test-cron-secret",
    APP_URL: "http://localhost:3000",
    PUBLIC_APP_URL: "https://felixjeong.com/lab/uwogitrank",
    ...overrides,
  });
}

export function appDeps(
  store: MemoryStore,
  options?: { config?: AppConfig; now?: Date; sink?: MemoryVerificationCodeSink; publicCache?: PublicCache },
): AppDeps & { sink: MemoryVerificationCodeSink } {
  const sink = options?.sink ?? new MemoryVerificationCodeSink();
  return {
    config: options?.config ?? testConfig(),
    store,
    now: options?.now ?? NOW,
    email: new UnconfiguredEmailSender(),
    sink,
    github: null,
    publicCache: options?.publicCache ?? directCache,
  };
}

export async function addStudent(
  store: MemoryStore,
  login: string,
  options?: {
    faculty?: string;
    program?: string;
    elo?: number;
    now?: Date;
    verified?: boolean;
    onboarded?: boolean;
  },
): Promise<UserRecord> {
  const now = options?.now ?? NOW;
  const user = await store.upsertGitHubUser(
    {
      githubId: githubId++,
      login,
      displayName: login,
      avatarUrl: null,
      htmlUrl: `https://github.com/${login}`,
    },
    now,
  );
  if (options?.verified === false) {
    if (options.elo !== undefined) store.setElo(user.id, options.elo);
    return (await store.getUserById(user.id)) as UserRecord;
  }
  let current = await store.markVerified(user.id, `${login}@uwo.ca`, "github", now);
  const faculty = options?.faculty ?? (options?.onboarded === false ? undefined : "science");
  const program = options?.program ?? (options?.onboarded === false ? undefined : "computer-science");
  if (faculty && program) {
    current = await store.setProfile(current.id, faculty, program, now);
  }
  if (options?.onboarded !== false && current.facultySlug && current.programSlug) {
    current = await store.completeOnboarding(current.id, now);
  }
  if (options?.elo !== undefined) store.setElo(current.id, options.elo);
  return (await store.getUserById(current.id)) as UserRecord;
}

export async function saveStats(
  store: MemoryStore,
  userId: string,
  stats: Partial<GithubStatsRecord> & { stars?: number; mergedPrs?: number; commits?: number },
  fetchedAt = "2026-12-12T08:00:00.000Z",
): Promise<void> {
  await store.saveGithubSuccess({
    userId,
    stars: stats.stars ?? 0,
    mergedPrs: stats.mergedPrs ?? 0,
    commits: stats.commits ?? 0,
    starsCapped: false,
    mergedPrsCapped: false,
    commitsCapped: false,
    hasSuccessfulFetch: true,
    fetchedAt,
    fetchError: null,
  });
}

export async function saveSnapshot(
  store: MemoryStore,
  user: UserRecord,
  capturedOn: string,
  counts: { stars: number; mergedPrs?: number; commits?: number; endorsements?: number; elo?: number },
): Promise<SnapshotRecord> {
  const fresh = (await store.getUserById(user.id)) as UserRecord;
  const snapshot: SnapshotRecord = {
    userId: user.id,
    capturedOn,
    stars: counts.stars,
    mergedPrs: counts.mergedPrs ?? 0,
    commits: counts.commits ?? 0,
    endorsements: counts.endorsements ?? 0,
    elo: counts.elo ?? fresh.elo,
    rankScore: rankScore({
      stars: counts.stars,
      mergedPrs: counts.mergedPrs ?? 0,
      commits: counts.commits ?? 0,
      endorsements: counts.endorsements ?? 0,
      elo: counts.elo ?? fresh.elo,
    }),
  };
  await store.upsertSnapshot(snapshot);
  return snapshot;
}

export function authedRequest(url: string, userId: string, config: AppConfig, init?: RequestInit): Request {
  const headers = new Headers(init?.headers);
  const token = issueSession(userId, config.sessionSecret, NOW.getTime());
  headers.set("cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}`);
  return new Request(url, { ...init, headers });
}
