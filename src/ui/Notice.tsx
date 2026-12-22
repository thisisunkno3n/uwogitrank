import { withBasePath } from "@/basePath";
import { ApiError } from "@/ui/api";
import { SIGN_IN_HREF } from "@/ui/guide";

export function Notice({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "Something went wrong.";
  if (error instanceof ApiError && error.code === "unauthenticated") {
    return (
      <p className="note" role="status">
        {message} <a href={SIGN_IN_HREF}>login</a>
      </p>
    );
  }
  if (error instanceof ApiError && error.code === "unverified") {
    return (
      <p className="note" role="status">
        {message} <a href={withBasePath("/signed-in")}>verify</a>
      </p>
    );
  }
  return (
    <p className="note" role="status">
      {message}
    </p>
  );
}
