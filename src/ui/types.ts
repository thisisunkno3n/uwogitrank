export interface ContributorJson {
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
  githubUrl: string;
}

export interface NamedSlug {
  slug: string;
  name: string;
}

export interface ScoreBreakdown {
  stars: number;
  mergedPrs: number;
  commits: number;
  endorsements: number;
  elo: number;
  baselineOn: string | null;
  windowStart: string | null;
}

export interface LeaderboardRow {
  rank: number;
  contributor: ContributorJson;
  faculty: NamedSlug | null;
  program: NamedSlug | null;
  secondaryFaculty?: NamedSlug | null;
  secondaryProgram?: NamedSlug | null;
  programLabel?: string | null;
  xUrl?: string | null;
  linkedinUrl?: string | null;
  websiteUrl?: string | null;
  endorse: { count: number; endorsedByMe: boolean };
  elo: number;
  score: number;
  share: { path: string; url: string };
  breakdown: ScoreBreakdown;
  stats: ProfileStats;
}

export interface LeaderboardResponse {
  period: string;
  faculty: string | null;
  program: string | null;
  generatedAt: string;
  rows: LeaderboardRow[];
}

export interface ProfileStats {
  stars: number;
  mergedPrs: number;
  commits: number;
  starsCapped: boolean;
  mergedPrsCapped: boolean;
  commitsCapped: boolean;
  fetchedAt: string | null;
}

export type PublicProfile = LeaderboardRow;

export interface FacultyInfo {
  slug: string;
  name: string;
  programs: NamedSlug[];
}

export interface FacultyCatalog {
  note: string;
  faculties: FacultyInfo[];
}

export interface MyAccount {
  login: string;
  displayName: string | null;
  githubUrl: string;
  verified: boolean;
  email: string | null;
  faculty: string | null;
  facultySlug: string | null;
  program: string | null;
  programSlug: string | null;
  secondaryFaculty?: string | null;
  secondaryFacultySlug?: string | null;
  secondaryProgram?: string | null;
  secondaryProgramSlug?: string | null;
  programLabel?: string | null;
  fullName?: string | null;
  alias?: string | null;
  displayPreference?: "name" | "alias";
  xUrl?: string | null;
  linkedinUrl?: string | null;
  websiteUrl?: string | null;
  customAvatarUrl?: string | null;
  avatarUrl?: string | null;
  effectiveDisplayName?: string;
  effectiveAvatarUrl?: string | null;
  onboardingCompletedAt?: string | null;
  onboarding?: {
    githubConnected: boolean;
    emailVerified: boolean;
    profileComplete: boolean;
    completed: boolean;
    nextStep: "email" | "github" | "verify" | "profile" | "done";
  };
  elo: number;
  score: number;
  refreshError: string | null;
  /** Logins this student endorses. Public responses are shared by everyone, so they cannot say. */
  endorsed?: string[];
}

export interface EndorseResult {
  endorsed: boolean;
  count: number;
  score: number;
}

export interface VerifyRequestResult {
  ok: true;
  delivered: boolean;
  reason: string;
  devSink?: true;
}

export interface ProgramMatch {
  id: string;
  label: string;
  facultySlug: string;
  facultyName: string;
  secondaryFacultySlug?: string;
  secondaryFacultyName?: string;
  isDualDegree: boolean;
}

export interface ProgramSearchResponse {
  query: string;
  matches: ProgramMatch[];
}

export interface ProfilePatchBody {
  programId?: string;
  fullName?: string;
  alias?: string;
  displayPreference?: "name" | "alias";
  xUrl?: string;
  linkedinUrl?: string;
  websiteUrl?: string;
  customAvatarUrl?: string;
}
