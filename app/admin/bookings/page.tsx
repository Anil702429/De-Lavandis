import Link from "next/link";
import { AppointmentsTable } from "@/components/admin/appointments-table";
import { getCurrentAdmin } from "@/lib/admin-auth";
import { buttonVariants } from "@/components/ui/button";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAppointmentPage, nepalDayStartIso, PAGE_SIZE } from "@/lib/admin-data";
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
  searchParams: Promise<{ view?: string; status?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const view: View = params.view && params.view in VIEWS ? (params.view as View) : "upcoming";
  const status = APPOINTMENT_STATUSES.includes(params.status as AppointmentStatus)
    ? (params.status as AppointmentStatus)
    : undefined;
  const query = (params.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params.page ?? "1", 10) || 1));

  const today = nowInNepal().date;
  const range =
    view === "today"
      ? [today, addDays(today, 1)]
      : view === "past"
        ? [addDays(today, -30), today]
        : [today, addDays(today, 91)];

  const isOwner = (await getCurrentAdmin())?.role === "owner";
  const result = await getAppointmentPage(nepalDayStartIso(range[0]), nepalDayStartIso(range[1]), {
    status,
    query,
    page,
    newestFirst: view === "past",
  });

  // Changing the range or status starts again at page 1; the search carries over.
  const href = (next: { view?: View; status?: AppointmentStatus | null; page?: number }) => {
    const v = next.view ?? view;
    const s = next.status === undefined ? status : next.status;
    const p = next.page ?? 1;
    const q = new URLSearchParams({ view: v, ...(s ? { status: s } : {}), ...(query ? { q: query } : {}), ...(p > 1 ? { page: String(p) } : {}) });
    return `/admin/bookings?${q}`;
  };

  const counts = result?.counts;
  const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const pages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = result ? Math.min(result.total, page * PAGE_SIZE) : 0;
  // "Past" lists newest first, so its next page holds older bookings.
  const [prevLabel, nextLabel] = view === "past" ? ["Newer", "Older"] : ["Earlier", "Later"];

  return (
    <>
      <AdminPageHeader title="Bookings" description="Bookings made online appear here instantly. Mark each one as it happens, or move it to another time.">
        <Link href="/admin/bookings/new" className={buttonVariants({ size: "sm" })}>New booking</Link>
      </AdminPageHeader>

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
          {[null, ...APPOINTMENT_STATUSES].map((s) => {
            const n = counts ? (s ? counts[s] : all) : null;
            const current = s === (status ?? null);
            return (
              <Link
                key={s ?? "all"}
                href={href({ status: s })}
                aria-current={current ? "true" : undefined}
                data-status-count={s ?? "all"}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-[2px] border px-3 text-sm",
                  current ? "border-espresso bg-espresso text-warm-white" : "border-line hover:border-espresso/50",
                  n === 0 && !current && "text-ink-muted",
                )}
              >
                {s ? STATUS_LABELS[s] : "All"}
                {n !== null && (
                  <span className={cn("tabular-nums", current ? "text-warm-white/75" : "text-ink-muted")}>{n}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {result ? (
        <>
          <AppointmentsTable
            key={`${view}-${status ?? "all"}`}
            appointments={result.rows}
            total={result.total}
            query={query}
            canVoid={isOwner}
            emptyText={status ? `No ${STATUS_LABELS[status].toLowerCase()} bookings ${VIEWS[view].span}.` : VIEWS[view].empty}
          />
          {status && result.total === 0 && (
            <p className="mt-4 text-center">
              <Link href={href({ status: null })} className="link-line text-sm">Show all statuses</Link>
            </p>
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6" data-pagination>
              <p className="meta text-sm tabular-nums">
                {first}–{last} of {result.total} · page {page} of {pages}
              </p>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Link href={href({ page: page - 1 })} rel="prev" className={buttonVariants({ variant: "outline", size: "sm" })}>{prevLabel}</Link>
                ) : null}
                {page < pages ? (
                  <Link href={href({ page: page + 1 })} rel="next" className={buttonVariants({ variant: "outline", size: "sm" })}>{nextLabel}</Link>
                ) : null}
              </div>
            </nav>
          )}
        </>
      ) : (
        <LoadError />
      )}
    </>
  );
}
