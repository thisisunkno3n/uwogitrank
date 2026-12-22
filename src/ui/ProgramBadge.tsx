import { programBadge, type ProgramPlacement } from "@/ui/programs";

export function ProgramBadge({ placement, shorten = false }: { placement: ProgramPlacement; shorten?: boolean }) {
  const badge = programBadge(placement);
  if (!badge) return null;
  return (
    <span className="badge" data-dual={badge.dual ? "true" : undefined} title={badge.title}>
      {shorten && badge.short !== badge.text ? (
        <>
          <span className="wide-only">{badge.text}</span>
          <span className="narrow-only">{badge.short}</span>
        </>
      ) : (
        badge.text
      )}
    </span>
  );
}
