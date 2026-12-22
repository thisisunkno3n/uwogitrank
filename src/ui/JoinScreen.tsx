"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { useSearchParams } from "next/navigation";
import { withBasePath } from "@/basePath";
import { AnimatedCheck } from "@/ui/AnimatedCheck";
import { ApiError, completeOnboarding, confirmCode, getLeaderboard, getMe, requestCode, startOnboarding } from "@/ui/api";
import { Avatar } from "@/ui/Avatar";
import { findRow, type Viewer } from "@/ui/board";
import { CodeInput } from "@/ui/CodeInput";
import { accountName, plural } from "@/ui/format";
import { Brand } from "@/ui/Frame";
import { CONNECT_HREF } from "@/ui/guide";
import { ArrowIcon, GitHubIcon, MailIcon, TrophyIcon } from "@/ui/icons";
import {
  deliveryNote,
  emailProblem,
  JOIN_STEPS,
  joinErrorMessage,
  readDraft,
  RESEND_SECONDS,
  saveDraft,
  startOf,
  stepStatuses,
  type JoinDraft,
  type StepNumber,
} from "@/ui/join";
import { Notice } from "@/ui/Notice";
import { ProfileFields, useProfileForm } from "@/ui/ProfileFields";
import type { ProfileValues } from "@/ui/profileForm";
import { ProgressRail } from "@/ui/ProgressRail";
import type { MyAccount } from "@/ui/types";
import { publishViewer, useViewer } from "@/ui/viewer";

const ADVANCE_MS = 1300;
const NEEDS_NEW_CODE = new Set(["missing", "expired", "too_many_attempts"]);

function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : "Something went wrong.";
}

export function JoinShell({ children }: { children: ReactNode }) {
  return (
    <div className="join">
      <header className="join-top">
        <Brand />
      </header>
      <main className="join-main">{children}</main>
    </div>
  );
}

export function JoinLoading() {
  return (
    <div className="card join-card" role="status" aria-busy="true">
      <span className="sr">Loading your progress</span>
      <i className="skeleton" style={{ width: "100%", height: 30 }} />
      <i className="skeleton" style={{ width: "55%", height: 26, marginTop: 40 }} />
      <i className="skeleton" style={{ width: "100%", height: 46, marginTop: 24 }} />
    </div>
  );
}

function Verified({ title, detail, advancing, onNext }: { title: string; detail?: string; advancing: boolean; onNext: () => void }) {
  return (
    <div className="verified">
      <AnimatedCheck size={52} />
      <div role="status">
        <p className="verified-title">{title}</p>
        {detail ? <p className="field-hint">{detail}</p> : null}
      </div>
      {advancing ? null : (
        <button type="button" className="btn btn-primary btn-block" onClick={onNext}>
          Continue
          <ArrowIcon className="btn-arrow" />
        </button>
      )}
    </div>
  );
}

function EmailForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: string;
  submitLabel: string;
  onSubmit: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = emailProblem(email);
    setProblem(found);
    if (found) {
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await onSubmit(email.trim().toLowerCase());
    } catch (caught) {
      setProblem(messageOf(caught));
      setBusy(false);
    }
  }

  return (
    <form className="fields" noValidate onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label className="field-label" htmlFor="join-email">
          Western email
        </label>
        <div className="input-wrap">
          <MailIcon />
          <input
            ref={input}
            id="join-email"
            type="email"
            autoComplete="email"
            placeholder="you@uwo.ca"
            value={email}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "join-email-error" : "join-email-hint"}
            onChange={(event) => {
              setEmail(event.target.value);
              setProblem(null);
            }}
            onBlur={() => {
              if (email.trim()) setProblem((current) => current ?? emailProblem(email));
            }}
          />
        </div>
        {problem ? (
          <p className="field-error" id="join-email-error" role="alert">
            {problem}
          </p>
        ) : (
          <p className="field-hint" id="join-email-hint">
            At Ivey? Use your @uwo.ca address too.
          </p>
        )}
      </div>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "Checking" : submitLabel}
        <ArrowIcon className="btn-arrow" />
      </button>
    </form>
  );
}

function CodeForm({
  email,
  sentAt,
  initialNote,
  onSent,
  onVerified,
  onChangeEmail,
}: {
  email: string;
  sentAt: number | null;
  initialNote: { ok: boolean; text: string } | null;
  onSent: (at: number) => void;
  onVerified: (me: MyAccount) => void;
  onChangeEmail: () => void;
}) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState(initialNote);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const wait = sentAt ? Math.max(0, Math.ceil((sentAt + RESEND_SECONDS * 1000 - now) / 1000)) : 0;
  const waiting = wait > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [waiting]);

  async function confirm(value: string) {
    setBusy(true);
    setProblem(null);
    try {
      await confirmCode(email, value);
      onVerified(await getMe());
    } catch (caught) {
      setCode("");
      setProblem(messageOf(caught));
      setBusy(false);
      // This code is spent or was never sent, so do not make the student wait for another.
      if (caught instanceof ApiError && NEEDS_NEW_CODE.has(caught.code)) onSent(Date.now() - RESEND_SECONDS * 1000);
    }
  }

  async function resend() {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      setNote(deliveryNote(await requestCode(email), email));
      onSent(Date.now());
    } catch (caught) {
      setProblem(messageOf(caught));
      if (caught instanceof ApiError && caught.code === "rate_limited") onSent(Date.now());
    } finally {
      setNow(Date.now());
      setBusy(false);
    }
  }

  return (
    <div className="fields">
      <div className="field">
        <label className="field-label" htmlFor="join-code">
          6-digit code
        </label>
        <CodeInput
          value={code}
          disabled={busy}
          invalid={Boolean(problem)}
          describedBy={problem ? "join-code-error" : "join-code-hint"}
          onChange={(next) => {
            setCode(next);
            if (next) setProblem(null);
            if (next.length === 6) void confirm(next);
          }}
        />
        {problem ? (
          <p className="field-error" id="join-code-error" role="alert">
            {problem}
          </p>
        ) : null}
        <p className={note && !note.ok ? "field-error" : "field-hint"} id="join-code-hint" role="status">
          {busy ? "Checking" : (note?.text ?? "The code lasts 15 minutes. Check your junk folder if you do not see it.")}
        </p>
      </div>
      <div className="code-acts">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || waiting} onClick={() => void resend()}>
          {waiting ? (
            <>
              Resend code in <span className="tabular">{wait}s</span>
            </>
          ) : (
            "Resend code"
          )}
        </button>
        <button type="button" className="text-btn" disabled={busy} onClick={onChangeEmail}>
          Use a different email
        </button>
      </div>
    </div>
  );
}

function ProfileStep({
  me,
  draft,
  onDone,
}: {
  me: MyAccount;
  draft: RefObject<ProfileValues | null>;
  onDone: (me: MyAccount) => void;
}) {
  const form = useProfileForm(me, true, draft);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await form.save(completeOnboarding);
    if (saved) onDone(saved);
  }
  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <ProfileFields me={me} form={form} programRequired />
      <Notice error={form.failure} />
      <button type="submit" className="btn btn-primary btn-block form-end" disabled={form.saving}>
        {form.saving ? "Saving" : "Finish & Join Leaderboard"}
      </button>
    </form>
  );
}

function Finished({ me }: { me: MyAccount }) {
  const [rank, setRank] = useState<{ rank: number; total: number } | null>(null);
  useEffect(() => {
    let cancel = false;
    getLeaderboard("all", null, null)
      .then((board) => {
        const row = findRow(board.rows, me.login);
        if (!cancel && row) setRank({ rank: row.rank, total: board.rows.length });
      })
      .catch(() => {
        /* Rank is extra. The student is on the board either way. */
      });
    return () => {
      cancel = true;
    };
  }, [me.login]);

  return (
    <div className="finished">
      <p role="status">
        {rank ? (
          <>
            Welcome, {accountName(me)}. You are <strong className="tabular">#{rank.rank}</strong> of {plural(rank.total, "student")}.
          </>
        ) : (
          <>Welcome, {accountName(me)}.</>
        )}
      </p>
      <p className="field-hint">You are on the leaderboard. GitHub numbers fill in now or on the nightly refresh.</p>
      <div className="finished-acts">
        <a className="btn btn-primary btn-block" href={withBasePath("/leaderboard")}>
          <TrophyIcon />
          View Leaderboard
        </a>
        <a className="btn btn-ghost btn-block" href={withBasePath(`/u/${me.login}`)}>
          View My Profile
        </a>
      </div>
    </div>
  );
}

function Flow({ viewer }: { viewer: Exclude<Viewer, { state: "loading" }> }) {
  const params = useSearchParams();
  const me = viewer.state === "signedIn" ? viewer.me : null;
  const verified = Boolean(me?.verified);
  const errorCode = params.get("error");
  const emailTaken = errorCode === "email_taken" && !verified;
  const flowError = joinErrorMessage(errorCode);

  // Read once: the draft decides where the flow opens, then this component owns it.
  const [opening] = useState(() => {
    const draft = emailTaken ? null : readDraft();
    return { draft, start: startOf(viewer, draft, params.get("step")) };
  });
  const [draft, setDraft] = useState<JoinDraft | null>(() => {
    if (!opening.draft) return null;
    // The callback sends the code just before it redirects here.
    const returned = opening.draft.connecting && viewer.state === "signedIn";
    return returned
      ? { ...opening.draft, connecting: false, savedAt: Date.now(), codeSentAt: Date.now() }
      : { ...opening.draft, connecting: false };
  });
  const [step, setStep] = useState<StepNumber>(opening.start.step);
  const [finished, setFinished] = useState(opening.start.finished);
  const [advancing, setAdvancing] = useState(opening.start.autoAdvance);
  const [direction, setDirection] = useState<"next" | "back">("next");
  const [codeNote, setCodeNote] = useState<{ ok: boolean; text: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepBody = useRef<HTMLDivElement>(null);
  const profileDraft = useRef<ProfileValues | null>(null);
  const view = finished ? "finished" : `step-${step}`;
  const lastView = useRef(view);

  useEffect(() => {
    saveDraft(verified ? null : draft);
  }, [draft, verified]);

  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    // The code field takes focus itself.
    if (!stepBody.current?.contains(document.activeElement)) heading.current?.focus();
  }, [view]);

  function go(next: StepNumber) {
    setAdvancing(false);
    setDirection(next < step ? "back" : "next");
    setFinished(false);
    setStep(next);
  }

  useEffect(() => {
    if (!advancing) return;
    const timer = window.setTimeout(() => {
      setAdvancing(false);
      setDirection("next");
      setStep(3);
    }, ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [advancing]);

  async function sendCode(email: string) {
    const result = await requestCode(email);
    setCodeNote(deliveryNote(result, email));
    setDraft({ email, savedAt: Date.now(), codeSentAt: Date.now(), connecting: false });
  }

  async function onEmail(email: string) {
    if (me && draft?.email === email && draft.codeSentAt) {
      go(2);
      return;
    }
    if (me) {
      await sendCode(email);
    } else {
      await startOnboarding(email);
      setDraft({ email, savedAt: Date.now(), codeSentAt: null, connecting: false });
    }
    go(2);
  }

  function onVerified(next: MyAccount) {
    publishViewer(next);
    setAdvancing(true);
  }

  const statuses = stepStatuses({ current: step, finished, hasEmail: Boolean(draft?.email), verified });
  const codeEmail = draft?.codeSentAt ? draft.email : null;

  let title: string;
  let lede: ReactNode = null;
  let body: ReactNode;

  if (finished && me) {
    title = "You're on the board";
    body = <Finished me={me} />;
  } else if (step === 1) {
    if (me && verified) {
      title = "Your Western email";
      body = <Verified title={`Verified as ${me.email ?? `@${me.login}`}`} advancing={advancing} onNext={() => go(2)} />;
    } else {
      title = "What's your Western email?";
      lede = "Only Western students are ranked. Your email stays private.";
      body = <EmailForm initial={draft?.email ?? ""} submitLabel="Continue" onSubmit={onEmail} />;
    }
  } else if (step === 2) {
    if (!me) {
      title = "Connect your GitHub";
      lede = "Your public work is what gets scored. If your @uwo.ca email is already on GitHub, you are verified right away.";
      body = (
        <div className="fields">
          <a
            className="btn btn-dark btn-block btn-lg"
            href={CONNECT_HREF}
            onClick={() => {
              if (draft) saveDraft({ ...draft, connecting: true });
            }}
          >
            <GitHubIcon size={20} />
            Connect GitHub
          </a>
          <p className="field-hint centered">Reads your public profile and email addresses. No access to private code.</p>
        </div>
      );
    } else if (verified) {
      title = "GitHub connected";
      body = (
        <Verified title={`Connected as @${me.login}`} detail={me.email ? `Verified as ${me.email}` : undefined} advancing={advancing} onNext={() => go(3)} />
      );
    } else {
      title = codeEmail ? "Check your email" : "Verify your Western email";
      lede = codeEmail ? (
        <>
          Enter the code for <strong>{codeEmail}</strong>.
        </>
      ) : (
        "GitHub is connected. We will email a 6-digit code to your @uwo.ca address."
      );
      body = (
        <>
          <p className="connected">
            <Avatar contributor={{ login: me.login, displayName: accountName(me), avatarUrl: me.effectiveAvatarUrl ?? null }} size={24} />
            GitHub connected as <strong>@{me.login}</strong>
          </p>
          {emailTaken && !codeEmail ? (
            <p className="notice" role="alert">
              The @uwo.ca address on this GitHub account is already verified on another one. Log in with that account, or use a different address.
            </p>
          ) : null}
          {codeEmail ? (
            <CodeForm
              email={codeEmail}
              sentAt={draft?.codeSentAt ?? null}
              initialNote={codeNote}
              onSent={(at) => setDraft((current) => (current ? { ...current, codeSentAt: at } : current))}
              onVerified={onVerified}
              onChangeEmail={() => {
                setCodeNote(null);
                setDraft(null);
              }}
            />
          ) : (
            <EmailForm initial={draft?.email ?? ""} submitLabel="Send code" onSubmit={sendCode} />
          )}
        </>
      );
    }
  } else {
    title = "Set up your profile";
    lede = "This is what other students see. You can change it any time.";
    body = me ? (
      <ProfileStep
        me={me}
        draft={profileDraft}
        onDone={(next) => {
          publishViewer(next);
          setDirection("next");
          setFinished(true);
        }}
      />
    ) : null;
  }

  return (
    <div className="card join-card">
      <ProgressRail current={step} statuses={statuses} onVisit={go} />
      <div key={view} ref={stepBody} className="join-step" data-direction={direction} data-finished={finished ? "true" : undefined}>
        {finished ? (
          <AnimatedCheck size={84} celebrate />
        ) : (
          <p className="join-count">
            Step {step} of {JOIN_STEPS.length}
          </p>
        )}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {lede ? <p className="join-lede">{lede}</p> : null}
        {viewer.state === "unknown" && viewer.error && step === 1 ? <Notice error={viewer.error} /> : null}
        {flowError && errorCode !== "email_taken" ? (
          <p className="notice" role="alert">
            {flowError}
          </p>
        ) : null}
        {body}
      </div>
      <p className="sr" aria-live="polite">
        {finished ? "All steps complete" : advancing ? "Verified. Next, your profile." : `Step ${step} of ${JOIN_STEPS.length}: ${JOIN_STEPS[step - 1]!.label}`}
      </p>
    </div>
  );
}

export function JoinScreen() {
  const viewer = useViewer();
  return <JoinShell>{viewer.state === "loading" ? <JoinLoading /> : <Flow viewer={viewer} />}</JoinShell>;
}
