import { formatNum, plural } from "@/ui/format";
import { COLUMN_HELP } from "@/ui/guide";
import { HeartIcon } from "@/ui/icons";

export function EndorseButton({
  count,
  endorsed,
  canEndorse,
  mine,
  name,
  pending,
  onEndorse,
}: {
  count: number;
  endorsed: boolean;
  canEndorse: boolean;
  mine: boolean;
  name: string;
  pending: boolean;
  onEndorse: () => void;
}) {
  if (!canEndorse || mine) {
    const hint = mine ? "You cannot endorse yourself." : "Join and verify your @uwo.ca email to endorse.";
    return (
      <span className="endorse" title={hint}>
        <HeartIcon size={15} />
        <span aria-hidden="true">{formatNum(count)}</span>
        <span className="sr">{plural(count, "endorsement")}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="endorse"
      aria-pressed={endorsed}
      aria-label={`Endorse ${name}, ${plural(count, "endorsement")}`}
      title={endorsed ? "Remove your endorsement" : COLUMN_HELP.endorse}
      disabled={pending}
      onClick={onEndorse}
    >
      <HeartIcon size={15} filled={endorsed} />
      <span>{formatNum(count)}</span>
    </button>
  );
}
