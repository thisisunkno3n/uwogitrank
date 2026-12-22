import { normalizeUwoEmail } from "@/domain/emailAddress";
import type { GitHubEmail } from "@/auth/githubOAuth";

export function pickVerifiedUwoEmail(emails: readonly GitHubEmail[]): string | null {
  const matches = emails
    .filter((email) => email.verified)
    .map((email) => normalizeUwoEmail(email.email))
    .filter((email): email is string => email !== null);
  const primary = emails.find((email) => email.primary && email.verified && normalizeUwoEmail(email.email));
  if (primary) return normalizeUwoEmail(primary.email);
  return matches[0] ?? null;
}
