import { withBasePath } from "@/basePath";
import { ApiError } from "@/ui/api";
import { SIGN_IN_HREF } from "@/ui/guide";

export function Notice({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "Something went wrong.";
  const code = error instanceof ApiError ? error.code : null;
  return (
    <p className="notice" role="alert">
      {message}
      {code === "unauthenticated" ? <a href={SIGN_IN_HREF}>Log in</a> : null}
      {code === "unverified" || code === "onboarding_incomplete" ? <a href={withBasePath("/join")}>Finish joining</a> : null}
    </p>
  );
}
