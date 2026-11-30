import Link from "next/link";
import { AppointmentsTable } from "@/components/admin/appointments-table";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAppointments, nepalDayStartIso } from "@/lib/admin-data";
import { addDays, APPOINTMENT_STATUSES, nowInNepal, STATUS_LABELS, type AppointmentStatus } from "@/lib/booking";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bookings" };

const VIEWS = {
  upcoming: { label: "Upcoming", empty: "No upcoming bookings.", span: "in the next 90 days" },
  today: { label: "Today", empty: "Nothing booked for today.", span: "today" },
  past: { label: "Past 30 days", empty: "No bookings in the past 30 days.", span: "in the past 30 days" },
} as const;
type View = keyof typeof VIEWS;

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; status?: string }>;
}) {
  const params = await searchParams;
  const view: View = params.view && params.view in VIEWS ? (params.view as View) : "upcoming";
  const status = APPOINTMENT_STATUSES.includes(params.status as AppointmentStatus)
    ? (params.status as AppointmentStatus)
    : undefined;

  const today = nowInNepal().date;
  const range =
    view === "today"
      ? [today, addDays(today, 1)]
      : view === "past"
        ? [addDays(today, -30), today]
        : [today, addDays(today, 91)];

  const appointments = await getAppointments(nepalDayStartIso(range[0]), nepalDayStartIso(range[1]), {
    status,
    newestFirst: view === "past",
  });

  const href = (next: { view?: View; status?: AppointmentStatus | null }) => {
    const v = next.view ?? view;
    const s = next.status === undefined ? status : next.status;
    const query = new URLSearchParams({ view: v, ...(s ? { status: s } : {}) });
    return `/admin/bookings?${query}`;
  };

  return (
    <>
      <AdminPageHeader title="Bookings" description="Bookings made online appear here instantly. Mark each one as it happens." />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-6">
        <nav aria-label="Time range" className="flex gap-1 border-b border-line">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link
              key={v}
              href={href({ view: v })}
              aria-current={v === view ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-[0.9375rem]",
                v === view ? "border-espresso" : "border-transparent text-ink-muted hover:text-espresso",
              )}
            >
              {VIEWS[v].label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Status" className="flex flex-wrap gap-1.5">
          {[null, ...APPOINTMENT_STATUSES].map((s) => (
            <Link
              key={s ?? "all"}
              href={href({ status: s })}
              aria-current={s === (status ?? null) ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-[2px] border px-3 text-sm",
                s === (status ?? null) ? "border-espresso bg-espresso text-warm-white" : "border-line hover:border-espresso/50",
              )}
            >
              {s ? STATUS_LABELS[s] : "All"}
            </Link>
          ))}
        </nav>
      </div>

      {appointments ? (
        <>
          <AppointmentsTable
            appointments={appointments}
            emptyText={status ? `No ${STATUS_LABELS[status].toLowerCase()} bookings ${VIEWS[view].span}.` : VIEWS[view].empty}
          />
          {status && appointments.length === 0 && (
            <p className="mt-4 text-center">
              <Link href={href({ status: null })} className="link-line text-sm">Show all statuses</Link>
            </p>
          )}
        </>
      ) : (
        <LoadError />
      )}
    </>
  );
}
