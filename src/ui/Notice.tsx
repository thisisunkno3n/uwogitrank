import { ApiError } from "@/ui/api";

export function Notice({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "Something went wrong.";
  if (error instanceof ApiError && error.code === "unauthenticated") {
    return (
      <p className="note" role="status">
        {message} <a href="/api/auth/github">login</a>
      </p>
    );
  }
  if (error instanceof ApiError && error.code === "unverified") {
    return (
      <p className="note" role="status">
        {message} <a href="/signed-in">verify</a>
      </p>
    );
  }
  return (
    <p className="note" role="status">
      {message}
    </p>
  );
}
