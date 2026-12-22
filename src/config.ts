import { appBaseUrl, BASE_PATH } from "@/basePath";

export interface AppConfig {
  appUrl: string;
  publicAppUrl: string;
  cookiePath: string;
  sessionSecret: string;
  codePepper: string;
  githubClientId: string | null;
  githubClientSecret: string | null;
  githubToken: string | null;
  cronSecret: string | null;
  databaseUrl: string | null;
  databaseSsl: "require" | "disable";
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  emailProvider: string | null;
  resendApiKey: string | null;
  resendFrom: string | null;
  nodeEnv: string;
  vercelEnv: string | null;
  production: boolean;
  devCodeSink: boolean;
  allowMemoryStore: boolean;
  devCodeSinkPath: string;
}

export type EnvSource = Record<string, string | undefined>;

function blankToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function isProductionEnv(env: EnvSource): boolean {
  return env.NODE_ENV === "production" || env.VERCEL_ENV === "production";
}

export function readConfig(env: EnvSource = process.env): AppConfig {
  const production = isProductionEnv(env);
  const cookiePath = env.COOKIE_PATH?.trim() || BASE_PATH;
  return {
    appUrl: appBaseUrl(env.APP_URL?.trim() || "http://localhost:3000"),
    publicAppUrl: appBaseUrl(env.PUBLIC_APP_URL?.trim() || `https://felixjeong.com${BASE_PATH}`),
    cookiePath: cookiePath.startsWith("/") && !cookiePath.includes(";") && !cookiePath.includes("\n") ? cookiePath : BASE_PATH,
    sessionSecret: env.SESSION_SECRET?.trim() ?? "",
    codePepper: env.CODE_PEPPER?.trim() ?? "",
    githubClientId: blankToNull(env.GITHUB_CLIENT_ID),
    githubClientSecret: blankToNull(env.GITHUB_CLIENT_SECRET),
    githubToken: blankToNull(env.GITHUB_TOKEN),
    cronSecret: blankToNull(env.CRON_SECRET),
    databaseUrl: blankToNull(env.DATABASE_URL),
    databaseSsl: env.DATABASE_SSL === "disable" ? "disable" : "require",
    supabaseUrl: blankToNull(env.SUPABASE_URL),
    supabaseServiceRoleKey: blankToNull(env.SUPABASE_SERVICE_ROLE_KEY),
    emailProvider: blankToNull(env.EMAIL_PROVIDER)?.toLowerCase() ?? null,
    resendApiKey: blankToNull(env.RESEND_API_KEY),
    resendFrom: blankToNull(env.RESEND_FROM),
    nodeEnv: env.NODE_ENV ?? "development",
    vercelEnv: blankToNull(env.VERCEL_ENV),
    production,
    devCodeSink: !production && env.DEV_CODE_SINK === "1",
    allowMemoryStore: !production && env.ALLOW_MEMORY_STORE === "1",
    devCodeSinkPath: env.DEV_CODE_SINK_PATH?.trim() || "",
  };
}
