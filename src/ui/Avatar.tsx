import type { ContributorJson } from "@/ui/types";

export function Avatar({ contributor, size }: { contributor: ContributorJson; size: number }) {
  if (contributor.avatarUrl) {
    return (
      <img
        className="avatar"
        src={contributor.avatarUrl}
        width={size}
        height={size}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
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
