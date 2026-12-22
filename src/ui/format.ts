import type { ContributorJson } from "@/ui/types";

export function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 1000) / 1000;
  if (Object.is(rounded, -0)) return "0";
  return rounded
    .toFixed(3)
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1");
}

export function personName(contributor: Pick<ContributorJson, "login" | "displayName">): string {
  const name = contributor.displayName?.trim();
  return name ? name : contributor.login;
}

export function orUnset(value: string | null | undefined): string {
  return value && value.trim().length > 0 ? value : "not set";
}

export function dayStamp(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : value;
}
