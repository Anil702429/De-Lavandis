"use client";

import { useEffect, useRef, useState } from "react";
import { setAppointmentStatus } from "@/app/admin/_actions/appointments";
import type { AppointmentStatus } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { MoveBooking } from "./move-booking";
import { useAdminAction } from "./use-admin-action";

type Step = { label: string; status: AppointmentStatus; confirm?: string; confirmLabel?: string; done: string };

/** The status changes that make sense from each state. Every change can be reversed. */
const NEXT: Record<AppointmentStatus, Step[]> = {
  confirmed: [
    { label: "Completed", status: "completed", done: "Marked completed" },
    {
      label: "No-show",
      status: "no_show",
      confirm: "Mark as a no-show?",
      confirmLabel: "Yes, no-show",
      done: "Marked as a no-show",
    },
    {
      label: "Cancel",
      status: "cancelled",
      confirm: "Cancel this booking? Its time opens to other customers straight away.",
      confirmLabel: "Yes, cancel",
      done: "Cancelled. The time is free again",
    },
  ],
  completed: [{ label: "Undo", status: "confirmed", done: "Back to confirmed" }],
  no_show: [{ label: "Undo", status: "confirmed", done: "Back to confirmed" }],
  cancelled: [{ label: "Restore", status: "confirmed", done: "Restored" }],
};

const quiet = "border-line text-ink-muted hover:border-danger hover:text-danger";
const firm = "border-espresso/30 hover:border-espresso";

export function AppointmentActions({
  id,
  status,
  label,
  services = 1,
  date,
}: {
  id: string;
  status: AppointmentStatus;
  label?: string;
  /** The booking's date in salon time, where moving starts from. */
  date?: string;
  /** How many services the booking holds. Every action applies to all of them. */
  services?: number;
}) {
  const { pending, error, saved, run } = useAdminAction();
  const [asking, setAsking] = useState<Step | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moved, setMoved] = useState<string | null>(null);
  const yes = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) yes.current?.focus();
  }, [asking]);

  // Cancelling a booking with several services cancels all of them, never just one.
  const confirmText = (step: Step) =>
    step.status === "cancelled" && services > 1
      ? `Cancel this booking and all ${services} of its services? Every specialist's time opens to other customers straight away.`
      : step.confirm;

  const apply = (step: Step) => {
    setAsking(null);
    run(() => setAppointmentStatus(id, step.status), () => setLast(step.done));
  };

  const button = "h-9 rounded-[2px] border px-3 text-sm transition-colors duration-200 disabled:opacity-50";

  return (
    <div>
      {moving && date ? (
        <MoveBooking
          id={id}
          date={date}
          onClose={() => setMoving(false)}
          onMoved={(message) => {
            setMoving(false);
            setMoved(message);
            setLast(null);
          }}
        />
      ) : asking ? (
        <div
          className="rise max-w-[30ch] border-l-2 border-danger/60 pl-3"
          onKeyDown={(e) => e.key === "Escape" && setAsking(null)}
        >
          <p className="text-sm">{confirmText(asking)}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              ref={yes}
              type="button"
              disabled={pending}
              onClick={() => apply(asking)}
              aria-label={label ? `${asking.confirmLabel}: ${label}` : undefined}
              className={cn(button, "border-danger bg-danger text-warm-white hover:bg-danger/90")}
            >
              {asking.confirmLabel}
            </button>
            <button type="button" onClick={() => setAsking(null)} className={cn(button, firm)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {status === "confirmed" && date && (
            <button
              type="button"
              disabled={pending}
              aria-label={label ? `Move: ${label}` : undefined}
              onClick={() => {
                setMoved(null);
                setMoving(true);
              }}
              className={cn(button, firm)}
            >
              Move
            </button>
          )}
          {NEXT[status].map((step) => (
            <button
              key={step.status}
              type="button"
              disabled={pending}
              aria-label={label ? `${step.label}: ${label}` : undefined}
              onClick={() => (step.confirm ? setAsking(step) : apply(step))}
              className={cn(button, step.status === "cancelled" || step.status === "no_show" ? quiet : firm)}
            >
              {step.label}
            </button>
          ))}
        </div>
      )}
      <p role="status" aria-live="polite" className="text-sm">
        {pending ? (
          <span className="meta mt-2 block">Updating…</span>
        ) : saved && last ? (
          <span className="pop mt-2 block text-success">{last}.</span>
        ) : moved ? (
          <span className="pop mt-2 block text-success">{moved}.</span>
        ) : null}
      </p>
      {error && <p role="alert" className="mt-2 max-w-[28ch] text-sm text-danger">{error}</p>}
    </div>
  );
}
