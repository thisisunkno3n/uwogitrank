"use client";

import { useState } from "react";
import { CheckIcon, LinkIcon } from "@/ui/icons";

export function ShareButton({ url, name, wide = false }: { url: string; name: string; wide?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function onShare() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 1800);
  }

  const status = state === "copied" ? "Link copied" : state === "failed" ? "Copy failed" : "";
  return (
    <>
      <button
        type="button"
        className={wide ? "btn btn-ghost btn-sm" : "icon-btn icon-btn-sm"}
        data-state={state}
        aria-label={wide ? undefined : `Copy link to ${name}`}
        title={status || "Copy profile link"}
        onClick={() => void onShare()}
      >
        {state === "copied" ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
        {wide ? status || "Copy link" : null}
      </button>
      <span className="sr" role="status">
        {status}
      </span>
    </>
  );
}
