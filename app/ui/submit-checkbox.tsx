"use client";

import { useTransition } from "react";

type SubmitCheckboxProps = {
  checked: boolean;
  label?: string;
  description?: string;
  kind?: "checkbox" | "switch";
  name?: string;
  compact?: boolean;
};

export function SubmitCheckbox({
  checked,
  label,
  description,
  kind = "checkbox",
  name,
  compact = false
}: SubmitCheckboxProps) {
  const [isPending, startTransition] = useTransition();

  if (kind === "switch") {
    return (
      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
        <div className="min-w-0">
          {label ? <p className="text-sm font-medium text-[var(--text)]">{label}</p> : null}
          {description ? <p className="mt-1 text-sm text-[var(--muted)]">{description}</p> : null}
        </div>

        <span className="relative inline-flex items-center">
          <input
            name={name}
            type="checkbox"
            value="on"
            defaultChecked={checked}
            disabled={isPending}
            onChange={(event) => {
              startTransition(() => {
                event.currentTarget.form?.requestSubmit();
              });
            }}
            className="peer sr-only"
          />
          <span className="h-7 w-12 rounded-full bg-[rgba(123,113,104,0.28)] transition peer-checked:bg-[var(--accent)] peer-disabled:opacity-60" />
          <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition peer-checked:translate-x-5" />
        </span>
      </label>
    );
  }

  return (
    <label
      className={
        compact
          ? "flex cursor-pointer items-center justify-center"
          : "flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 transition hover:border-[rgba(138,103,71,0.32)]"
      }
    >
      <input
        name={name}
        type="checkbox"
        value="on"
        defaultChecked={checked}
        disabled={isPending}
        onChange={(event) => {
          startTransition(() => {
            event.currentTarget.form?.requestSubmit();
          });
        }}
        className="mt-1 h-4 w-4 rounded border-[var(--line)] text-[var(--accent)] accent-[var(--accent)]"
      />

      {!compact ? (
        <div className="min-w-0">
          {label ? <p className="text-sm font-medium text-[var(--text)]">{label}</p> : null}
          {description ? <p className="mt-1 text-sm text-[var(--muted)]">{description}</p> : null}
        </div>
      ) : null}
    </label>
  );
}
