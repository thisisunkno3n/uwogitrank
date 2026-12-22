import type { AppConfig } from "@/config";
import { isGitHubLogin } from "@/domain/login";

export interface GitHubEmail {
  email: string;
  verified: boolean;
  primary: boolean;
}

export interface GitHubIdentity {
  githubId: number;
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  emails: GitHubEmail[];
}

export function githubAuthorizationUrl(config: Pick<AppConfig, "appUrl" | "githubClientId">, state: string): string {
  if (!config.githubClientId) {
    throw new Error("GitHub OAuth client id is not set.");
  }
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.githubClientId);
  url.searchParams.set("redirect_uri", `${config.appUrl}/api/auth/github/callback`);
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);
  return url.toString();
}

export function mapGitHubUser(payload: unknown): Omit<GitHubIdentity, "emails"> {
  if (!payload || typeof payload !== "object") {
    throw new Error("GitHub user payload was empty.");
  }
  const row = payload as {
    id?: unknown;
    login?: unknown;
    name?: unknown;
    avatar_url?: unknown;
    html_url?: unknown;
  };
  if (typeof row.id !== "number" || typeof row.login !== "string" || !isGitHubLogin(row.login)) {
    throw new Error("GitHub user payload was missing a login.");
  }
  return {
    githubId: row.id,
    login: row.login,
    displayName: typeof row.name === "string" ? row.name : null,
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : null,
    htmlUrl: typeof row.html_url === "string" ? row.html_url : null,
  };
}

export function mapGitHubEmails(payload: unknown): GitHubEmail[] {
  if (!Array.isArray(payload)) return [];
  const emails: GitHubEmail[] = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const row = item as { email?: unknown; verified?: unknown; primary?: unknown };
    if (typeof row.email !== "string") continue;
    emails.push({
      email: row.email,
      verified: row.verified === true,
      primary: row.primary === true,
    });
  }
  return emails;
}

export interface GitHubOAuthClient {
  authorizationUrl(state: string): string;
  exchangeCode(code: string): Promise<string>;
  fetchIdentity(accessToken: string): Promise<GitHubIdentity>;
}

export function createGitHubOAuthClient(
  config: Pick<AppConfig, "appUrl" | "githubClientId" | "githubClientSecret">,
  fetchImpl: typeof fetch = fetch,
): GitHubOAuthClient {
  return {
    authorizationUrl(state: string) {
      return githubAuthorizationUrl(config, state);
    },
    async exchangeCode(code: string) {
      if (!config.githubClientId || !config.githubClientSecret) {
        throw new Error("GitHub OAuth is not configured.");
      }
      const response = await fetchImpl("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "user-agent": "uwogitrank",
        },
        body: JSON.stringify({
          client_id: config.githubClientId,
          client_secret: config.githubClientSecret,
          code,
          redirect_uri: `${config.appUrl}/api/auth/github/callback`,
        }),
      });
      const payload = (await response.json()) as { access_token?: unknown; error?: unknown };
      if (!response.ok || typeof payload.access_token !== "string") {
        throw new Error("GitHub did not return an access token.");
      }
      return payload.access_token;
    },
    async fetchIdentity(accessToken: string) {
      const headers = {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${accessToken}`,
        "user-agent": "uwogitrank",
        "x-github-api-version": "2022-11-28",
      };
      const userResponse = await fetchImpl("https://api.github.com/user", { headers });
      if (!userResponse.ok) {
        throw new Error("GitHub user lookup failed.");
      }
      const user = mapGitHubUser(await userResponse.json());
      const emailResponse = await fetchImpl("https://api.github.com/user/emails", { headers });
      const emails = emailResponse.ok ? mapGitHubEmails(await emailResponse.json()) : [];
      return { ...user, emails };
    },
  };
}
