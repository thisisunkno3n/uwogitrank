"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ApiError, getMe } from "@/ui/api";
import { sameLogin, type Viewer } from "@/ui/board";
import type { MyAccount } from "@/ui/types";

/** How long a page switch trusts the last `/api/me` before checking it again in the background. */
export const VIEWER_FRESH_MS = 60_000;

const LOADING: Viewer = { state: "loading" };
let current: Viewer = LOADING;
let checkedAt = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(viewer: Viewer) {
  current = viewer;
  for (const listener of listeners) listener();
}

/** Read `/api/me` at most once a minute, however many screens ask. */
export function loadViewer(): Promise<void> {
  if (pending) return pending;
  if (current.state !== "loading" && Date.now() - checkedAt < VIEWER_FRESH_MS) return Promise.resolve();
  const settle = (viewer: Viewer, at: number) => {
    // A save published a newer account while this was in flight.
    if (pending !== request) return;
    pending = null;
    checkedAt = at;
    publish(viewer);
  };
  const request: Promise<void> = getMe().then(
    (me) => settle({ state: "signedIn", me }, Date.now()),
    (caught: unknown) => {
      if (caught instanceof ApiError && caught.status === 401) settle({ state: "signedOut" }, Date.now());
      // A failed background check is not a sign out. Zero makes the next page try again.
      else settle(current.state === "signedIn" || current.state === "signedOut" ? current : { state: "unknown", error: caught }, 0);
    },
  );
  pending = request;
  return request;
}

/** Share a fresh `/api/me` body, so the header follows a save without another request. */
export function publishViewer(me: MyAccount) {
  pending = null;
  checkedAt = Date.now();
  publish({ state: "signedIn", me });
}

export function setEndorsed(login: string, endorsed: boolean) {
  if (current.state !== "signedIn") return;
  const others = (current.me.endorsed ?? []).filter((item) => !sameLogin(item, login));
  publishViewer({ ...current.me, endorsed: endorsed ? [...others, login] : others });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The signed-in student. Lives outside React, so switching pages neither refetches nor flashes it. */
export function useViewer(): Viewer {
  const viewer = useSyncExternalStore(
    subscribe,
    () => current,
    () => LOADING,
  );
  useEffect(() => {
    void loadViewer();
  }, []);
  return viewer;
}
