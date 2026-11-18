"use client";

import { setAppointmentStatus } from "@/app/admin/_actions/appointments";
import type { AppointmentStatus } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { useAdminAction } from "./use-admin-action";

/** The status changes that make sense from each state. Every change can be reversed. */
const NEXT: Record<AppointmentStatus, { label: string; status: AppointmentStatus }[]> = {
  confirmed: [
    { label: "Completed", status: "completed" },
    { label: "No-show", status: "no_show" },
    { label: "Cancel", status: "cancelled" },
  ],
  completed: [{ label: "Undo", status: "confirmed" }],
  no_show: [{ label: "Undo", status: "confirmed" }],
  cancelled: [{ label: "Restore", status: "confirmed" }],
};

export function AppointmentActions({ id, status }: { id: string; status: AppointmentStatus }) {
  const { pending, error, run } = useAdminAction();

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {NEXT[status].map((action) => (
          <button
            key={action.status}
            type="button"
            disabled={pending}
            onClick={() => run(() => setAppointmentStatus(id, action.status))}
            className={cn(
              "h-9 rounded-[2px] border px-3 text-sm transition-colors duration-200 disabled:opacity-50",
              action.status === "cancelled" || action.status === "no_show"
                ? "border-line text-ink-muted hover:border-danger hover:text-danger"
                : "border-espresso/30 hover:border-espresso",
            )}
          >
            {action.label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 max-w-[28ch] text-sm text-danger">{error}</p>}
    </div>
  );
}
