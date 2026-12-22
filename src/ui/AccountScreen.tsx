"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { withBasePath } from "@/basePath";
import { formatNum } from "@/ui/format";
import { Frame } from "@/ui/Frame";
import { SIGN_IN_HREF } from "@/ui/guide";
import { ArrowIcon, GitHubIcon } from "@/ui/icons";
import { joinHref } from "@/ui/join";
import { Notice } from "@/ui/Notice";
import { ProfileFields, useProfileForm } from "@/ui/ProfileFields";
import type { MyAccount } from "@/ui/types";
import { publishViewer, useViewer } from "@/ui/viewer";

export function SetupBanner({ me }: { me: MyAccount }) {
  if (!me.onboarding || me.onboarding.completed) return null;
  return (
    <div className="callout" data-kind="setup">
      <p>
        <strong>Finish setup.</strong>{" "}
        {me.verified ? "Finish your profile to join the leaderboard." : "Finish joining to appear on the leaderboard."}
      </p>
      <a className="btn btn-primary btn-sm" href={withBasePath(joinHref(me.onboarding.nextStep))}>
        Finish setup
        <ArrowIcon size={16} className="btn-arrow" />
      </a>
    </div>
  );
}

function Editor({ me }: { me: MyAccount }) {
  const programRequired = Boolean(me.programSlug);
  const form = useProfileForm(me, programRequired);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    const next = await form.save();
    if (!next) return;
    publishViewer(next);
    setSaved(true);
  }

  return (
    <div className="account">
      <form className="card account-form" noValidate onSubmit={(event) => void submit(event)} onChange={() => setSaved(false)}>
        <ProfileFields me={me} form={form} programRequired={programRequired} />
        <Notice error={form.failure} />
        <div className="form-end form-row">
          <button type="submit" className="btn btn-primary" disabled={form.saving}>
            {form.saving ? "Saving" : "Save changes"}
          </button>
          <span className="saved" role="status">
            {saved ? "Saved" : ""}
          </span>
        </div>
      </form>
      <aside className="card account-side" aria-label="Account">
        <dl>
          <div>
            <dt>Score</dt>
            <dd className="side-score">{formatNum(me.score)}</dd>
          </div>
          <div>
            <dt>GitHub</dt>
            <dd>
              <a href={me.githubUrl} target="_blank" rel="noopener noreferrer">
                @{me.login}
              </a>
            </dd>
          </div>
          <div>
            <dt>Western email</dt>
            <dd>{me.email ?? "Not verified"}</dd>
          </div>
        </dl>
        {me.refreshError ? <p className="field-error">Last GitHub refresh failed: {me.refreshError}</p> : null}
        {me.onboarding?.completed ? (
          <a className="btn btn-ghost btn-block" href={withBasePath(`/u/${me.login}`)}>
            View public profile
          </a>
        ) : null}
      </aside>
    </div>
  );
}

export function AccountScreen() {
  const emailTaken = useSearchParams().get("error") === "email_taken";
  const viewer = useViewer();
  useEffect(() => {
    if (viewer.state !== "signedIn") return;
    if (viewer.me.onboarding && !viewer.me.onboarding.completed) {
      window.location.replace(withBasePath(joinHref(viewer.me.onboarding.nextStep)));
    }
  }, [viewer]);
  return (
    <Frame current="account">
      <div className="page-head">
        <h1>Edit profile</h1>
        <p>Choose how you appear on the leaderboard.</p>
      </div>
      {emailTaken ? (
        <p className="notice" role="alert">
          That @uwo.ca address is already verified on another GitHub account.
        </p>
      ) : null}
      {viewer.state === "loading" ? (
        <div className="card account-form" role="status" aria-busy="true">
          <span className="sr">Loading your account</span>
          <i className="skeleton" style={{ width: "40%", height: 76 }} />
          <i className="skeleton" style={{ height: 46, marginTop: 24 }} />
          <i className="skeleton" style={{ height: 46, marginTop: 24 }} />
        </div>
      ) : null}
      {viewer.state === "unknown" ? <Notice error={viewer.error ?? new Error("Your account could not be loaded.")} /> : null}
      {viewer.state === "signedOut" ? (
        <div className="card empty">
          <h2>Log in to edit your profile</h2>
          <p>New here? Joining takes your @uwo.ca email and a GitHub account.</p>
          <div className="form-row">
            <a className="btn btn-dark" href={SIGN_IN_HREF}>
              <GitHubIcon />
              Log in with GitHub
            </a>
            <a className="btn btn-ghost" href={withBasePath("/join")}>
              Join
            </a>
          </div>
        </div>
      ) : null}
      {viewer.state === "signedIn" && viewer.me.onboarding && !viewer.me.onboarding.completed ? (
        <div className="card account-form" role="status" aria-busy="true">
          <span className="sr">Sending you back to finish joining</span>
          <i className="skeleton" style={{ width: "40%", height: 76 }} />
        </div>
      ) : null}
      {viewer.state === "signedIn" && (!viewer.me.onboarding || viewer.me.onboarding.completed) ? (
        <>
          <SetupBanner me={viewer.me} />
          <Editor me={viewer.me} />
        </>
      ) : null}
    </Frame>
  );
}
