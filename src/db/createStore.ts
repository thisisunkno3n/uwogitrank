import postgres from "postgres";
import type { AppConfig } from "@/config";
import { HttpError } from "@/domain/http";
import { MemoryStore } from "@/db/memory";
import { PostgresStore } from "@/db/postgres";
import { DB_QUERY_TIMEOUT_MS, withTimeout } from "@/db/timeout";
import type { Store } from "@/db/types";

const globalForDb = globalThis as unknown as { uwogitrankSql?: postgres.Sql };
let memoryStore: MemoryStore | null = null;

/** Transaction-pooler safe settings for Vercel serverless + Supabase. */
export function postgresClientOptions(config: AppConfig): postgres.Options<{}> & { max_pipeline: number } {
  return {
    ssl: config.databaseSsl === "require" ? ("require" as const) : false,
    prepare: false,
    // One instance serves several requests at once. A single socket would queue them behind each other.
    max: 3,
    max_pipeline: 1,
    idle_timeout: 5,
    connect_timeout: 8,
    max_lifetime: 60,
    keep_alive: 10,
    fetch_types: false,
    connection: { application_name: "uwogitrank" },
    onnotice: () => {},
  };
}

export function resetSql(): void {
  const sql = globalForDb.uwogitrankSql;
  globalForDb.uwogitrankSql = undefined;
  if (sql) void sql.end({ timeout: 1 }).catch(() => undefined);
}

function timedStore(store: Store): Store {
  return new Proxy(store, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) =>
        withTimeout(Promise.resolve((value as (...inner: unknown[]) => unknown).apply(target, args)), DB_QUERY_TIMEOUT_MS, resetSql);
    },
  }) as Store;
}

export function createStore(config: AppConfig): Store {
  if (config.databaseUrl) {
    if (!globalForDb.uwogitrankSql) {
      globalForDb.uwogitrankSql = postgres(config.databaseUrl, postgresClientOptions(config) as postgres.Options<{}>);
    }
    return timedStore(new PostgresStore(globalForDb.uwogitrankSql));
  }
  if (config.allowMemoryStore) {
    if (!memoryStore) memoryStore = new MemoryStore();
    return memoryStore;
  }
  throw new HttpError(503, "Database is not configured. Set DATABASE_URL.", "database_unconfigured");
}
