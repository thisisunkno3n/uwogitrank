"use client";

import { useState } from "react";

export function ShareButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onShare() {
    try {
      await navigator.clipboard.writeText(url);
      setFailed(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
      setFailed(true);
    }
  }

  return (
    <button
      type="button"
      className="textbtn share"
      data-copied={copied ? "true" : "false"}
      aria-label="share profile"
      title={url}
      onClick={() => void onShare()}
    >
      {copied ? "copied" : failed ? "copy failed" : "share"}
    </button>
  );
}
