"use client";

import { useEffect, useState } from "react";
import { ApiError, getMe } from "@/ui/api";
import type { Viewer } from "@/ui/board";

let pending: Promise<Viewer> | null = null;

function loadViewer(): Promise<Viewer> {
  if (!pending) {
    pending = getMe()
      .then((me): Viewer => ({ state: "signedIn", me }))
      .catch((caught: unknown): Viewer => {
        pending = null;
        if (caught instanceof ApiError && caught.status === 401) return { state: "signedOut" };
        return { state: "unknown" };
      });
  }
  return pending;
}

export function forgetViewer() {
  pending = null;
}

/** The signed-in student, shared by the nav and the screen so /api/me is read once per page. */
export function useViewer(): Viewer {
  const [viewer, setViewer] = useState<Viewer>({ state: "loading" });
  useEffect(() => {
    let cancel = false;
    void loadViewer().then((next) => {
      if (!cancel) setViewer(next);
    });
    return () => {
      cancel = true;
    };
  }, []);
  return viewer;
}
