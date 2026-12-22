import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { AppConfig } from "@/config";

export interface SinkRecord {
  userId: string;
  email: string;
  code: string;
  expiresAt: string;
}

export interface VerificationCodeSink {
  put(record: SinkRecord): Promise<void>;
  read(email: string): Promise<SinkRecord | null>;
}

export class NoopVerificationCodeSink implements VerificationCodeSink {
  async put(_record: SinkRecord): Promise<void> {}

  async read(_email: string): Promise<SinkRecord | null> {
    return null;
  }
}

export class MemoryVerificationCodeSink implements VerificationCodeSink {
  private readonly rows = new Map<string, SinkRecord>();

  async put(record: SinkRecord): Promise<void> {
    const email = record.email.toLowerCase();
    this.rows.set(email, { ...record, email });
  }

  async read(email: string): Promise<SinkRecord | null> {
    return this.rows.get(email.toLowerCase()) ?? null;
  }
}

export class FileVerificationCodeSink implements VerificationCodeSink {
  constructor(private readonly filePath: string) {}

  async put(record: SinkRecord): Promise<void> {
    const all = await this.readAll();
    const email = record.email.toLowerCase();
    all[email] = { userId: record.userId, email, code: record.code, expiresAt: record.expiresAt };
    await mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    await writeFile(this.filePath, JSON.stringify(all), { mode: 0o600 });
  }

  async read(email: string): Promise<SinkRecord | null> {
    const all = await this.readAll();
    return all[email.toLowerCase()] ?? null;
  }

  private async readAll(): Promise<Record<string, SinkRecord>> {
    try {
      const text = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed as Record<string, SinkRecord>;
    } catch {
      return {};
    }
  }
}

export function createVerificationCodeSink(config: AppConfig): VerificationCodeSink {
  if (!config.devCodeSink) return new NoopVerificationCodeSink();
  const filePath = config.devCodeSinkPath || path.join(process.cwd(), ".local", "verification-codes.json");
  return new FileVerificationCodeSink(filePath);
}
