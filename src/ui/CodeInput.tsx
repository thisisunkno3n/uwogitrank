"use client";

import { useEffect, useRef } from "react";
import { digitsOnly } from "@/ui/join";

/** One real input under six drawn slots, so paste, autofill, and screen readers work normally. */
export function CodeInput({
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!disabled) input.current?.focus();
  }, [disabled]);

  return (
    <div className="code" data-invalid={invalid ? "true" : undefined}>
      <input
        ref={input}
        id="join-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(digitsOnly(event.target.value))}
        onSelect={(event) => {
          const field = event.currentTarget;
          if (field.selectionStart === field.selectionEnd && field.selectionEnd !== field.value.length) {
            field.setSelectionRange(field.value.length, field.value.length);
          }
        }}
      />
      <div className="code-slots" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} data-active={index === Math.min(value.length, 5) ? "true" : undefined}>
            {value[index] ?? ""}
          </span>
        ))}
      </div>
    </div>
  );
}
