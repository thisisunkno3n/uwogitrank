/** A circle that turns Western purple while its checkmark draws in. */
export function AnimatedCheck({ size = 28, celebrate = false }: { size?: number; celebrate?: boolean }) {
  return (
    <span className="check" data-celebrate={celebrate ? "true" : undefined} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" focusable="false">
        <circle className="check-disc" cx="12" cy="12" r="12" />
        <path className="check-mark" pathLength={1} d="M7 12.4l3.3 3.3L17 9" />
      </svg>
    </span>
  );
}
