import postgres from "postgres";
import type { AppConfig } from "@/config";
import { HttpError } from "@/domain/http";
import { MemoryStore } from "@/db/memory";
import { PostgresStore } from "@/db/postgres";
import type { Store } from "@/db/types";

const globalForDb = globalThis as unknown as { uwogitrankSql?: postgres.Sql };
let memoryStore: MemoryStore | null = null;

export function createStore(config: AppConfig): Store {
  if (config.databaseUrl) {
    if (!globalForDb.uwogitrankSql) {
      globalForDb.uwogitrankSql = postgres(config.databaseUrl, {
        ssl: config.databaseSsl === "require" ? "require" : false,
        prepare: false,
        max: 1,
        idle_timeout: 20,
        connect_timeout: 10,
        onnotice: () => {},
      });
    }
    return new PostgresStore(globalForDb.uwogitrankSql);
  }
  if (config.allowMemoryStore) {
    if (!memoryStore) memoryStore = new MemoryStore();
    return memoryStore;
  }
  throw new HttpError(503, "Database is not configured. Set DATABASE_URL.", "database_unconfigured");
}
