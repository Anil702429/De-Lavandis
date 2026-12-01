"use client";

import { formatTime } from "@/lib/booking";
import { cn } from "@/lib/utils";

export type SalonSlots =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; slots: string[] }
  | { state: "error"; message: string };

/** The dashboard's compact time chooser: one button per free start time. */
export function SalonTimePicker({
  slots,
  value,
  onChange,
  idleText,
  emptyText,
  label = "Time",
}: {
  slots: SalonSlots;
  value: string;
  onChange: (time: string) => void;
  idleText: string;
  emptyText: string;
  label?: string;
}) {
  if (slots.state === "idle") return <p className="meta text-sm">{idleText}</p>;
  if (slots.state === "loading") return <p className="meta text-sm" aria-busy="true">Finding free times…</p>;
  if (slots.state === "error") return <p role="alert" className="text-sm text-danger">{slots.message}</p>;
  if (slots.slots.length === 0) return <p className="meta text-sm">{emptyText}</p>;
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {slots.slots.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={t === value}
          onClick={() => onChange(t)}
          className={cn(
            "h-9 min-w-[5.5rem] rounded-[2px] border px-3 text-sm tabular-nums transition-colors duration-200",
            t === value ? "border-espresso bg-espresso text-warm-white" : "border-line bg-warm-white hover:border-espresso/50",
          )}
        >
          {formatTime(t)}
        </button>
      ))}
    </div>
  );
}
