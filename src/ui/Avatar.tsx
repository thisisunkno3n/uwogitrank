"use client";

import { useState } from "react";

export interface AvatarPerson {
  login: string;
  displayName: string | null;
  avatarUrl: string | null;
}

/** A photo, or an initial when there is no photo or it fails to load. */
export function Avatar({
  contributor,
  size,
  onFail,
}: {
  contributor: AvatarPerson;
  size: number;
  onFail?: (url: string) => void;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = contributor.avatarUrl;
  if (url && url !== failedUrl) {
    return (
      <img
        className="avatar"
        src={url}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => {
          setFailedUrl(url);
          onFail?.(url);
        }}
      />
    );
  }
  const initial = (contributor.displayName?.trim() || contributor.login).charAt(0).toUpperCase();
  return (
    <span className="avatar avatar-blank" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {initial}
    </span>
  );
}
