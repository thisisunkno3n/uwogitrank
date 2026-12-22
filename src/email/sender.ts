import type { AppConfig } from "@/config";

export interface VerificationMail {
  to: string;
  code: string;
  minutesValid: number;
}

export type SendReason = "sent" | "provider_unset" | "not_configured" | "unknown_provider" | "provider_error";

export interface SendResult {
  delivered: boolean;
  reason: SendReason;
}

export interface VerificationEmailSender {
  sendVerificationCode(mail: VerificationMail): Promise<SendResult>;
}

export class UnconfiguredEmailSender implements VerificationEmailSender {
  async sendVerificationCode(_mail: VerificationMail): Promise<SendResult> {
    return { delivered: false, reason: "provider_unset" };
  }
}

export class UnknownProviderEmailSender implements VerificationEmailSender {
  async sendVerificationCode(_mail: VerificationMail): Promise<SendResult> {
    return { delivered: false, reason: "unknown_provider" };
  }
}

export class ResendEmailSender implements VerificationEmailSender {
  constructor(
    private readonly apiKey: string | null,
    private readonly from: string | null,
    private readonly fetchImpl: typeof fetch,
  ) {}

  async sendVerificationCode(mail: VerificationMail): Promise<SendResult> {
    if (!this.apiKey || !this.from) {
      return { delivered: false, reason: "not_configured" };
    }
    const response = await this.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [mail.to],
        subject: "Your UWO GitRank verification code",
        text: `Your UWO GitRank verification code is ${mail.code}. It expires in ${mail.minutesValid} minutes.`,
      }),
    });
    await response.body?.cancel();
    if (!response.ok) return { delivered: false, reason: "provider_error" };
    return { delivered: true, reason: "sent" };
  }
}

export function createEmailSender(config: AppConfig, fetchImpl: typeof fetch = fetch): VerificationEmailSender {
  if (!config.emailProvider) return new UnconfiguredEmailSender();
  if (config.emailProvider === "resend") {
    return new ResendEmailSender(config.resendApiKey, config.resendFrom, fetchImpl);
  }
  return new UnknownProviderEmailSender();
}
