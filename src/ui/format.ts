import type { ContributorJson } from "@/ui/types";

export function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 1000) / 1000;
  if (Object.is(rounded, -0)) return "0";
  return rounded.toLocaleString("en-CA", { maximumFractionDigits: 3 });
}

export function personName(contributor: Pick<ContributorJson, "login" | "displayName">): string {
  const name = contributor.displayName?.trim();
  return name ? name : contributor.login;
}

export function dayStamp(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : value;
}

export function accountName(me: { login: string; displayName: string | null; effectiveDisplayName?: string }): string {
  return me.effectiveDisplayName?.trim() || me.displayName?.trim() || me.login;
}

export function plural(count: number, noun: string): string {
  return `${formatNum(count)} ${count === 1 ? noun : `${noun}s`}`;
}
