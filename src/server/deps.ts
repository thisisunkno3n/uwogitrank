import type { AppConfig } from "@/config";
import { readConfig } from "@/config";
import { createStore } from "@/db/createStore";
import type { Store } from "@/db/types";
import { createEmailSender, type VerificationEmailSender } from "@/email/sender";
import { createVerificationCodeSink, type VerificationCodeSink } from "@/email/sink";

export interface AppDeps {
  config: AppConfig;
  store: Store;
  now: Date;
  email: VerificationEmailSender;
  sink: VerificationCodeSink;
}

export function loadDeps(now = new Date()): AppDeps {
  const config = readConfig();
  return {
    config,
    store: createStore(config),
    now,
    email: createEmailSender(config),
    sink: createVerificationCodeSink(config),
  };
}
