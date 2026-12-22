import { normalizeUwoEmail } from "@/domain/emailAddress";
import type { Viewer } from "@/ui/board";

export type StepNumber = 1 | 2 | 3;
export type StepStatus = "upcoming" | "active" | "complete";

export const JOIN_STEPS = [
  { step: 1, label: "Western Email" },
  { step: 2, label: "Connect GitHub" },
  { step: 3, label: "Your Profile" },
] as const;

export const RESEND_SECONDS = 60;
const DRAFT_KEY = "gitrank:join";
/** Matches the server's pending email cookie. */
const DRAFT_TTL_MS = 15 * 60 * 1000;

/** What the browser remembers across the trip to GitHub. The server's own copy is in an httpOnly cookie. */
export interface JoinDraft {
  email: string;
  savedAt: number;
  codeSentAt: number | null;
  /** True from leaving for GitHub until the student is back. */
  connecting: boolean;
}

export function readDraft(now = Date.now()): JoinDraft | null {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<JoinDraft> | null;
    if (!raw || typeof raw.email !== "string" || typeof raw.savedAt !== "number") return null;
    if (now - raw.savedAt > DRAFT_TTL_MS) return null;
    return {
      email: raw.email,
      savedAt: raw.savedAt,
      codeSentAt: typeof raw.codeSentAt === "number" ? raw.codeSentAt : null,
      connecting: raw.connecting === true,
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: JoinDraft | null) {
  try {
    if (draft) window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* Private browsing can refuse storage. The student types the email again instead. */
  }
}

export function emailProblem(input: string): string | null {
  const value = input.trim();
  if (!value) return "Enter your @uwo.ca email.";
  if (/@ivey\.(uwo\.)?ca$/i.test(value)) return "Ivey students use their @uwo.ca address here too.";
  if (!normalizeUwoEmail(value)) return "Use your @uwo.ca email, like you@uwo.ca.";
  return null;
}

export function digitsOnly(input: string): string {
  return input.replace(/\D/g, "").slice(0, 6);
}

export interface JoinStart {
  step: StepNumber;
  finished: boolean;
  /** The step is already satisfied: show its checkmark, then move on. */
  autoAdvance: boolean;
}

/** Where `/join` opens, from the account, the remembered draft, and `?step=`. */
export function startOf(viewer: Viewer, draft: JoinDraft | null, requested: string | null): JoinStart {
  if (viewer.state !== "signedIn") {
    return { step: draft && requested !== "email" ? 2 : 1, finished: false, autoAdvance: false };
  }
  const { me } = viewer;
  if (!me.verified) return { step: 2, finished: false, autoAdvance: false };
  if (me.onboarding?.completed) return { step: 3, finished: true, autoAdvance: false };
  if (requested === "profile") return { step: 3, finished: false, autoAdvance: false };
  return { step: 3, finished: false, autoAdvance: false };
}

export const JOIN_ERRORS: Record<string, string> = {
  oauth_cancelled: "GitHub sign in was cancelled. Connect GitHub again when you are ready.",
  bad_state: "That GitHub sign in expired. Connect GitHub again.",
  missing_code: "GitHub did not finish sign in. Connect GitHub again.",
  oauth_failed: "GitHub sign in failed. Connect GitHub again.",
  oauth_unconfigured: "GitHub sign in is not set up on this server yet.",
  email_taken: "That @uwo.ca address is already verified on another GitHub account.",
};

export function joinErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return JOIN_ERRORS[code] ?? "Sign in did not finish. Try again.";
}

export function stepStatuses(input: {
  current: StepNumber;
  finished: boolean;
  hasEmail: boolean;
  verified: boolean;
}): Record<StepNumber, StepStatus> {
  const done: Record<StepNumber, boolean> = {
    1: input.hasEmail || input.verified,
    2: input.verified,
    3: input.finished,
  };
  const status = (step: StepNumber): StepStatus => {
    if (done[step]) return "complete";
    return input.current === step ? "active" : "upcoming";
  };
  return { 1: status(1), 2: status(2), 3: status(3) };
}

export function joinHref(nextStep: string | undefined): string {
  if (nextStep === "profile") return "/join?step=profile";
  if (nextStep === "verify" || nextStep === "github") return "/join";
  return "/join";
}

export function deliveryNote(result: { delivered: boolean; reason: string; devSink?: boolean }, email: string): {
  ok: boolean;
  text: string;
} {
  if (result.devSink) return { ok: true, text: `Code for ${email} saved to the local development file.` };
  if (result.delivered) return { ok: true, text: `Code sent to ${email}.` };
  if (result.reason === "provider_error") return { ok: false, text: "The email could not be sent. Try again in a minute." };
  return { ok: false, text: "Verification email is not set up on this server yet, so no code was sent." };
}
