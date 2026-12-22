import { describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createEmailSender } from "@/email/sender";
import { createVerificationCodeSink, FileVerificationCodeSink, NoopVerificationCodeSink } from "@/email/sink";
import { handleDevVerificationCode } from "@/server/handlers";
import { MemoryStore } from "@/db/memory";
import { appDeps, testConfig } from "./helpers";

describe("email", () => {
  it("does not send when EMAIL_PROVIDER is unset", async () => {
    const fetchImpl = vi.fn();
    const sender = createEmailSender(testConfig(), fetchImpl);
    const result = await sender.sendVerificationCode({ to: "a@uwo.ca", code: "123456", minutesValid: 15 });
    expect(result).toEqual({ delivered: false, reason: "provider_unset" });
    expect(fetchImpl).not.toHaveBeenCalled();
    const unknown = createEmailSender(testConfig({ EMAIL_PROVIDER: "postmark" }), fetchImpl);
    expect(await unknown.sendVerificationCode({ to: "a@uwo.ca", code: "123456", minutesValid: 15 })).toMatchObject({
      delivered: false,
      reason: "unknown_provider",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts to Resend only when that provider is fully configured", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("{}", { status: 202 }));
    const missing = createEmailSender(testConfig({ EMAIL_PROVIDER: "resend" }), fetchImpl);
    expect(await missing.sendVerificationCode({ to: "a@uwo.ca", code: "123456", minutesValid: 15 })).toMatchObject({
      reason: "not_configured",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    const ready = createEmailSender(
      testConfig({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test", RESEND_FROM: "UWO GitRank <rank@example.com>" }),
      fetchImpl,
    );
    expect(await ready.sendVerificationCode({ to: "a@uwo.ca", code: "123456", minutesValid: 15 })).toEqual({
      delivered: true,
      reason: "sent",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body.to).toEqual(["a@uwo.ca"]);
    expect(body.text).toContain("123456");
  });

  it("writes the dev sink only outside production and never logs the code", async () => {
    expect(createVerificationCodeSink(testConfig({ NODE_ENV: "production", DEV_CODE_SINK: "1" }))).toBeInstanceOf(NoopVerificationCodeSink);
    const dir = await mkdtemp(path.join(os.tmpdir(), "uwogitrank-"));
    const sink = new FileVerificationCodeSink(path.join(dir, "codes.json"));
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    await sink.put({ userId: "u", email: "a@uwo.ca", code: "654321", expiresAt: "2026-12-12T16:00:00.000Z" });
    expect(await sink.read("A@uwo.ca")).toMatchObject({ code: "654321" });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    spies.forEach((spy) => spy.mockRestore());

    const hidden = appDeps(new MemoryStore(), { config: testConfig() });
    await hidden.sink.put({ userId: "u", email: "a@uwo.ca", code: "999999", expiresAt: "2026-12-12T16:00:00.000Z" });
    const response = await handleDevVerificationCode(new Request("http://localhost/api/dev/verification-code?email=a@uwo.ca"), hidden);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("999999");
  });
});
