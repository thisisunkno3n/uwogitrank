import { AnimatedCheck } from "@/ui/AnimatedCheck";
import { JOIN_STEPS, type StepNumber, type StepStatus } from "@/ui/join";

const SPOKEN: Record<StepStatus, string> = { complete: "completed", active: "current", upcoming: "not started" };

export function ProgressRail({
  current,
  statuses,
  onVisit,
}: {
  current: StepNumber;
  statuses: Record<StepNumber, StepStatus>;
  onVisit: (step: StepNumber) => void;
}) {
  return (
    <ol className="rail" aria-label="Progress">
      {JOIN_STEPS.map(({ step, label }) => {
        const status = statuses[step];
        const here = step === current;
        return (
          <li key={step} data-status={status} data-here={here ? "true" : undefined} aria-current={here ? "step" : undefined}>
            <button type="button" className="rail-step" disabled={status !== "complete" || here} onClick={() => onVisit(step)}>
              <span className="rail-dot">{status === "complete" ? <AnimatedCheck size={30} /> : step}</span>
              <span className="rail-label">
                {label}
                <span className="sr">, {SPOKEN[status]}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
