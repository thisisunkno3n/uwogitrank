export type StoreErrorCode =
  | "conflict"
  | "bad_login"
  | "bad_email"
  | "self"
  | "not_found"
  | "already_voted"
  | "pair_already_voted"
  | "bad_winner"
  | "not_voter"
  | "bad_battle";

export class StoreError extends Error {
  constructor(public readonly code: StoreErrorCode) {
    super(code);
    this.name = "StoreError";
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === "23505";
}
