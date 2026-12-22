import type { AppConfig } from "@/config";
import { readConfig } from "@/config";
import { createStore } from "@/db/createStore";
import type { Store } from "@/db/types";
import { createEmailSender, type VerificationEmailSender } from "@/email/sender";
import { createVerificationCodeSink, type VerificationCodeSink } from "@/email/sink";
import { directCache, nextPublicCache, type PublicCache } from "@/server/publicCache";
import { createGitHubClient, type GitHubPublicClient } from "@/github/client";

export interface AppDeps {
  config: AppConfig;
  store: Store;
  now: Date;
  email: VerificationEmailSender;
  sink: VerificationCodeSink;
  github: GitHubPublicClient | null;
  publicCache: PublicCache;
}

export function loadDeps(now = new Date()): AppDeps {
  const config = readConfig();
  return {
    config,
    store: createStore(config),
    now,
    email: createEmailSender(config),
    sink: createVerificationCodeSink(config),
    github: config.githubToken ? createGitHubClient({ token: config.githubToken }) : null,
    // The in-memory store dies with the process, so nothing that outlives it may be cached.
    publicCache: config.databaseUrl ? nextPublicCache : directCache,
  };
}
