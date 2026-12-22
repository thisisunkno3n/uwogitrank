"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { withBasePath } from "@/basePath";
import { logOut } from "@/ui/api";
import { Avatar } from "@/ui/Avatar";
import { SIGN_IN_HREF } from "@/ui/guide";
import { CloseIcon, MenuIcon } from "@/ui/icons";
import { joinHref } from "@/ui/join";
import { accountName } from "@/ui/format";
import { useWarmBoard } from "@/ui/publicData";
import type { MyAccount } from "@/ui/types";
import { useViewer } from "@/ui/viewer";

export type Section = "leaderboard" | "scores" | "account" | null;

const LINKS = [
  { id: "leaderboard", href: "/leaderboard", label: "Leaderboard" },
  { id: "scores", href: "/how-scores-work", label: "How scores work" },
] as const;

export function Brand() {
  return (
    <Link className="brand" href="/">
      <img src={withBasePath("/mustang.png")} width={62} height={24} alt="" />
      <span>Western Git Rank</span>
    </Link>
  );
}

async function signOut() {
  try {
    await logOut();
  } catch {
    /* The cookie clear is the point. A failed call still sends the student home. */
  }
  // A full load on purpose: it drops everything held in memory for this student.
  window.location.assign(withBasePath("/"));
}

function HeaderMenu({ me, current }: { me: MyAccount | null; current: Section }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      className="menu"
      data-kind={me ? "account" : "links"}
      ref={root}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={me ? "menu-avatar" : "icon-btn"}
        aria-label={me ? `Account menu for ${me.login}` : "Menu"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {me ? (
          <Avatar contributor={{ login: me.login, displayName: accountName(me), avatarUrl: me.effectiveAvatarUrl ?? me.avatarUrl ?? null }} size={34} />
        ) : open ? (
          <CloseIcon />
        ) : (
          <MenuIcon />
        )}
      </button>
      <div className="menu-panel" id={panelId} hidden={!open}>
        {me ? (
          <p className="menu-who">
            <strong>{accountName(me)}</strong>
            <span>@{me.login}</span>
          </p>
        ) : null}
        <ul
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setOpen(false);
          }}
        >
          {LINKS.map((link) => (
            <li key={link.id} className="narrow-only">
              <Link href={link.href} aria-current={current === link.id ? "page" : undefined}>
                {link.label}
              </Link>
            </li>
          ))}
          {me ? (
            <>
              <li>
                <Link href={me.onboarding?.completed ? `/u/${me.login}` : joinHref(me.onboarding?.nextStep)}>My Profile</Link>
              </li>
              <li>
                <Link
                  href={me.onboarding?.completed ? "/signed-in" : joinHref(me.onboarding?.nextStep)}
                  aria-current={current === "account" ? "page" : undefined}
                >
                  Edit Profile
                </Link>
              </li>
              {me.onboarding?.completed ? null : (
                <li>
                  <Link className="menu-setup" href={joinHref(me.onboarding?.nextStep)}>
                    Finish Setup
                  </Link>
                </li>
              )}
              <li className="menu-end">
                <button type="button" onClick={() => void signOut()}>
                  Log out
                </button>
              </li>
            </>
          ) : (
            <li>
              <a href={SIGN_IN_HREF}>Log in</a>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

export function Frame({ current, children }: { current: Section; children: ReactNode }) {
  const viewer = useViewer();
  useWarmBoard();
  const me = viewer.state === "signedIn" ? viewer.me : null;

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <div className="wrap app-header-row">
          <Brand />
          <nav className="app-nav" aria-label="Primary">
            {LINKS.map((link) => (
              <Link key={link.id} href={link.href} aria-current={current === link.id ? "page" : undefined}>
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="app-actions" data-loading={viewer.state === "loading" ? "true" : undefined}>
            {me ? null : (
              <>
                <a className="btn btn-ghost btn-sm wide-only" href={SIGN_IN_HREF}>
                  Log in
                </a>
                <Link className="btn btn-primary btn-sm" href="/join">
                  Join
                </Link>
              </>
            )}
            <HeaderMenu me={me} current={current} />
          </div>
        </div>
      </header>
      <main id="main" className="wrap page" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </>
  );
}

export function Footer() {
  return (
    <footer className="wrap foot">
      <Link href="/how-scores-work">How scores work</Link>
      <span>Not affiliated with Western University</span>
    </footer>
  );
}
