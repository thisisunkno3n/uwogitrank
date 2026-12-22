"use client";

import { useEffect, useState } from "react";
import { ApiError, getMe } from "@/ui/api";
import type { Viewer } from "@/ui/board";
import type { MyAccount } from "@/ui/types";

let pending: Promise<Viewer> | null = null;
const listeners = new Set<(viewer: Viewer) => void>();

function loadViewer(): Promise<Viewer> {
  if (!pending) {
    pending = getMe()
      .then((me): Viewer => ({ state: "signedIn", me }))
      .catch((caught: unknown): Viewer => {
        pending = null;
        if (caught instanceof ApiError && caught.status === 401) return { state: "signedOut" };
        return { state: "unknown", error: caught };
      });
  }
  return pending;
}

export function forgetViewer() {
  pending = null;
}

/** Share a fresh `/api/me` body, so the header follows a save without another request. */
export function publishViewer(me: MyAccount) {
  const viewer: Viewer = { state: "signedIn", me };
  pending = Promise.resolve(viewer);
  for (const listener of listeners) listener(viewer);
}

/** The signed-in student, shared by the header and the screen so /api/me is read once per page. */
export function useViewer(): Viewer {
  const [viewer, setViewer] = useState<Viewer>({ state: "loading" });
  useEffect(() => {
    let cancel = false;
    listeners.add(setViewer);
    void loadViewer().then((next) => {
      if (!cancel) setViewer(next);
    });
    return () => {
      cancel = true;
      listeners.delete(setViewer);
    };
  }, []);
  return viewer;
}
