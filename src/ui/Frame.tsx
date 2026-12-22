"use client";

import type { ReactNode } from "react";
import { withBasePath } from "@/basePath";
import { logOut } from "@/ui/api";
import { SIGN_IN_HREF } from "@/ui/guide";
import { forgetViewer, useViewer } from "@/ui/viewer";

const LINKS = [
  { id: "board", href: "/", label: "board" },
  { id: "me", href: "/signed-in", label: "me" },
] as const;

export function Frame({
  current,
  children,
}: {
  current: (typeof LINKS)[number]["id"] | null;
  children: ReactNode;
}) {
  const viewer = useViewer();

  async function signOut() {
    try {
      await logOut();
    } catch {
      /* The cookie clear is the point. A failed call still sends the user home. */
    }
    forgetViewer();
    window.location.assign(withBasePath("/"));
  }

  const handle = viewer.state === "signedIn" ? viewer.me.login.trim() : "";
  const signedIn = viewer.state === "signedIn";

  return (
    <div className="frame">
      <header className="top">
        <a className="name" href={withBasePath("/")}>
          uwo gitrank
        </a>
        <nav className="nav" aria-label="Primary">
          {LINKS.map((link) => (
            <span className="item" key={link.id}>
              <a href={withBasePath(link.href)} aria-current={current === link.id ? "page" : undefined}>
                {link.label}
              </a>
              <span className="sep" aria-hidden="true">
                /
              </span>
            </span>
          ))}
          <span className="item">
            {signedIn ? (
              <button
                type="button"
                className="textbtn"
                title="logout"
                aria-label={handle.length > 0 ? `logout ${handle}` : "logout"}
                onClick={() => void signOut()}
              >
                {handle.length > 0 ? handle : "logout"}
              </button>
            ) : (
              <a href={SIGN_IN_HREF}>login</a>
            )}
          </span>
        </nav>
      </header>
      <main className="stage sheet">{children}</main>
    </div>
  );
}
