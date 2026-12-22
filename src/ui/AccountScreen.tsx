"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { withBasePath } from "@/basePath";
import { ApiError, confirmCode, getFaculties, getLeaderboard, getMe, getProfile, patchMe, requestCode } from "@/ui/api";
import { findRow } from "@/ui/board";
import { Frame } from "@/ui/Frame";
import { dayStamp, orUnset, personName } from "@/ui/format";
import { ScoreBreakdown, SignInLink } from "@/ui/guide";
import { Notice } from "@/ui/Notice";
import type { FacultyCatalog, MyAccount, PublicProfile } from "@/ui/types";

function verifyNote(result: { delivered: boolean; reason: string; devSink?: boolean }): string {
  if (result.devSink) return "Code saved locally.";
  if (result.delivered || result.reason === "sent") return "Code sent. Check your @uwo.ca inbox.";
  if (result.reason === "provider_unset" || result.reason === "not_configured") {
    return "Code stored, but mail is not configured yet.";
  }
  if (result.reason === "unknown_provider") return "Mail provider is not recognized.";
  if (result.reason === "provider_error") return "Mail could not be sent.";
  return "Code stored.";
}

export interface Step {
  id: "github" | "email" | "program";
  label: string;
  done: boolean;
  detail: string;
}

export function joinSteps(me: MyAccount | null): Step[] {
  const placed = Boolean(me?.facultySlug && me?.programSlug);
  return [
    {
      id: "github",
      label: "sign in with github",
      done: Boolean(me),
      detail: me ? `Signed in as ${me.login}.` : "Your public GitHub work is what gets scored.",
    },
    {
      id: "email",
      label: "verify your @uwo.ca email",
      done: Boolean(me?.verified),
      detail: me?.verified
        ? "Verified. You are on the board."
        : "Proves you are a Western student. A verified @uwo.ca address on GitHub counts automatically.",
    },
    {
      id: "program",
      label: "pick your faculty and program",
      done: placed,
      detail: placed
        ? `${me?.faculty ?? ""}, ${me?.program ?? ""}.`
        : "Optional, but it puts you in the faculty and program filters.",
    },
  ];
}

export function JoinSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="steps">
      {steps.map((step, index) => (
        <li key={step.id} data-done={step.done ? "true" : "false"}>
          <span className="step-mark" aria-hidden="true">
            {step.done ? "done" : index + 1}
          </span>
          <span className="step-text">
            <span className="step-label">
              {step.label}
              <span className="sr">{step.done ? ", done" : ", to do"}</span>
            </span>
            <span className="step-detail">{step.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function AccountScreen() {
  const params = useSearchParams();
  const emailTaken = params.get("error") === "email_taken";
  const [me, setMe] = useState<MyAccount | null>(null);
  const [catalog, setCatalog] = useState<FacultyCatalog | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [rank, setRank] = useState<{ rank: number; total: number } | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [faculty, setFaculty] = useState("");
  const [program, setProgram] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    getMe()
      .then((next) => {
        if (cancel) return;
        setMe(next);
        setFaculty(next.facultySlug ?? "");
        setProgram(next.programSlug ?? "");
      })
      .catch((caught: unknown) => {
        if (cancel) return;
        if (caught instanceof ApiError && caught.code === "unauthenticated") setSignedOut(true);
        else setError(caught);
      });
    getFaculties()
      .then((next) => {
        if (!cancel) setCatalog(next);
      })
      .catch(() => {
        /* Faculty names still render from /api/me when the catalog is down. */
      });
    return () => {
      cancel = true;
    };
  }, []);

  const verifiedLogin = me?.verified ? me.login : null;
  const score = me?.score ?? null;

  useEffect(() => {
    if (!verifiedLogin) return;
    let cancel = false;
    getProfile(verifiedLogin)
      .then((next) => {
        if (!cancel) setProfile(next);
      })
      .catch(() => {
        /* The breakdown is extra. The account still works without it. */
      });
    getLeaderboard("all", null, null)
      .then((board) => {
        if (cancel) return;
        const row = findRow(board.rows, verifiedLogin);
        setRank(row ? { rank: row.rank, total: board.rows.length } : null);
      })
      .catch(() => {
        /* Same: rank is extra. */
      });
    return () => {
      cancel = true;
    };
  }, [verifiedLogin, score]);

  const facultyInfo = catalog?.faculties.find((item) => item.slug === faculty) ?? null;
  const fetched = dayStamp(profile?.stats.fetchedAt ?? null);

  async function onVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      if (intent === "confirm") {
        await confirmCode(email.trim(), code.trim());
        const next = await getMe();
        setMe(next);
        setNote("Verified. You are on the board.");
      } else {
        const result = await requestCode(email.trim());
        setNote(verifyNote(result));
      }
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const next = await patchMe(faculty, program);
      setMe(next);
      setFaculty(next.facultySlug ?? "");
      setProgram(next.programSlug ?? "");
      setNote("Saved.");
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame current="me">
      <div className="sheet-head">
        <h1 className="sheet-title">me</h1>
        <p className="lede">Your place on the board and how your score is built.</p>
      </div>
      <div className="sheet-body">
        {emailTaken ? (
          <p className="note" role="status">
            That @uwo.ca address is already verified on another GitHub account.
          </p>
        ) : null}
        {!me && !signedOut && !error ? (
          <p className="note" role="status" aria-busy="true">
            Loading your account…
          </p>
        ) : null}
        {signedOut ? (
          <>
            <div className="callout" data-kind="signed-out">
              <p>Sign in with GitHub to join the board and see your score.</p>
              <SignInLink />
            </div>
            <h2 className="sub">getting on the board</h2>
            <JoinSteps steps={joinSteps(null)} />
          </>
        ) : null}
        {me ? (
          <>
            {me.verified ? (
              <div className="callout" data-kind="ranked">
                {rank ? (
                  <p className="standing">
                    <span className="cap">your rank</span>
                    <span className="rank-big">#{rank.rank}</span>
                    <span>
                      of {rank.total} {rank.total === 1 ? "student" : "students"}, all time
                    </span>
                  </p>
                ) : (
                  <p>You are verified. Your rank appears once the board loads.</p>
                )}
                <a href={withBasePath(`/u/${me.login}`)}>public profile</a>
              </div>
            ) : null}

            <h2 className="sub">getting on the board</h2>
            <JoinSteps steps={joinSteps(me)} />

            {me.verified ? (
              <>
                <h2 className="sub">your score</h2>
                {profile ? (
                  <>
                    <ScoreBreakdown breakdown={profile.breakdown} score={profile.score} />
                    <p className="cite">
                      {fetched ? `GitHub numbers fetched ${fetched}.` : "GitHub numbers have not been fetched yet. They refresh once a night."}
                    </p>
                  </>
                ) : (
                  <p className="note" role="status" aria-busy="true">
                    Loading your breakdown…
                  </p>
                )}
                {me.refreshError ? <p className="note">Last GitHub refresh failed: {me.refreshError}</p> : null}
              </>
            ) : null}

            <h2 className="sub">account</h2>
            <dl className="about">
              <div>
                <dt>github</dt>
                <dd>
                  <a href={me.githubUrl} target="_blank" rel="noopener noreferrer">
                    {personName(me)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>email</dt>
                <dd>{orUnset(me.email)}</dd>
              </div>
              <div>
                <dt>faculty</dt>
                <dd>{orUnset(me.faculty)}</dd>
              </div>
              <div>
                <dt>program</dt>
                <dd>{orUnset(me.program)}</dd>
              </div>
            </dl>

            {me.verified ? null : (
              <form onSubmit={(event) => void onVerify(event)}>
                <h2 className="sub">verify your @uwo.ca email</h2>
                <label className="field">
                  <span>uwo email</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    placeholder="you@uwo.ca"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>code</span>
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6 digit code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </label>
                <p className="actions">
                  <button type="submit" className="textbtn cta" value="request" disabled={busy}>
                    send code
                  </button>
                  <button type="submit" className="textbtn" value="confirm" disabled={busy || code.trim().length === 0}>
                    confirm
                  </button>
                </p>
              </form>
            )}
            {me.verified ? (
              <form onSubmit={(event) => void onSave(event)}>
                <h2 className="sub">faculty and program</h2>
                <label className="pick field">
                  <span>faculty</span>
                  <select value={faculty} onChange={(event) => { setFaculty(event.target.value); setProgram(""); }} required>
                    <option value="">choose</option>
                    {(catalog?.faculties ?? (faculty ? [{ slug: faculty, name: me.faculty ?? faculty, programs: [] }] : [])).map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="pick field">
                  <span>program</span>
                  <select value={program} onChange={(event) => setProgram(event.target.value)} required>
                    <option value="">choose</option>
                    {(facultyInfo?.programs ?? (program ? [{ slug: program, name: me.program ?? program }] : [])).map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="actions">
                  <button type="submit" className="textbtn cta" disabled={busy || !faculty || !program}>
                    save
                  </button>
                </p>
                {catalog?.note ? <p className="cite">{catalog.note}</p> : null}
              </form>
            ) : null}
            {note ? (
              <p className="note" role="status">
                {note}
              </p>
            ) : null}
          </>
        ) : null}
        <Notice error={error} />
      </div>
    </Frame>
  );
}
