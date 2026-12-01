import { getCurrentAdmin } from "@/lib/admin-auth";
import Link from "next/link";
import { AdminPageHeader, LoadError, Stat, StatusBadge } from "@/components/admin/ui";
import { getAdminStaff, getAppointments, nepalDayStartIso } from "@/lib/admin-data";
import { addDays, formatDateLong, formatTime, nowInNepal, toNepal } from "@/lib/booking";
import { formatBs } from "@/lib/nepali-date";
import { cn } from "@/lib/utils";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const isOwner = (await getCurrentAdmin())?.role === "owner";
  const now = nowInNepal();
  const today = now.date;
  const monthStart = `${today.slice(0, 8)}01`;
  const nextMonthStart = `${addDays(monthStart, 32).slice(0, 8)}01`;

  const [month, upcoming, staff] = await Promise.all([
    getAppointments(nepalDayStartIso(monthStart), nepalDayStartIso(nextMonthStart)),
    getAppointments(nepalDayStartIso(today), nepalDayStartIso(addDays(today, 7))),
    getAdminStaff(),
  ]);
  if (!month || !upcoming || !staff) return <LoadError />;

  const live = (s: string) => s === "confirmed" || s === "completed";
  const todays = upcoming.filter((a) => toNepal(a.starts_at).date === today);
  const revenue = month.filter((a) => live(a.status)).reduce((sum, a) => sum + a.price_npr, 0);
  const lost = month.filter((a) => a.status === "cancelled" || a.status === "no_show").length;
  const scheduleStaff = staff.filter((s) => s.active);
  const comingUp = upcoming.filter((a) => a.status === "confirmed" && toNepal(a.starts_at).date > today);
  // Each specialist's own services today: one entry per service, not per booking, so a
  // booking shared by several people appears on each person's card for their part.
  const todaysServices = todays
    .filter((a) => a.status !== "cancelled")
    .flatMap((a) => a.items.map((item) => ({ ...item, booking: a, key: `${a.id}-${item.position}` })));
  // Where each of today's appointments sits relative to the current time in the salon.
  const timing = (a: { starts_at: string; ends_at: string }) => {
    const start = toNepal(a.starts_at).time;
    const end = toNepal(a.ends_at).time;
    return end <= now.time ? "done" : start <= now.time ? "now" : "later";
  };

  return (
    <>
      <AdminPageHeader title="Overview" description={`${formatDateLong(today)} · ${formatBs(today)}`}>
        {isOwner && <Link href="/admin/reports" className="link-line text-sm">Reports</Link>}
      </AdminPageHeader>

      <section aria-label="Totals" className="grid grid-cols-2 gap-px bg-line xl:grid-cols-4">
        <Stat label="Today" value={todays.filter((a) => live(a.status)).length} note="Booked appointments" />
        <Stat label="Next 7 days" value={upcoming.filter((a) => live(a.status)).length} note="Including today" />
        {isOwner ? (
          <Stat label="Booked value this month" unit="NPR" value={revenue.toLocaleString("en-US")} note="Confirmed and completed" />
        ) : (
          <Stat label="Completed this month" value={month.filter((a) => a.status === "completed").length} note="Appointments" />
        )}
        <Stat label="Cancelled or missed" value={lost} note="This month" />
      </section>

      <section className="mt-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="title">Today&apos;s schedule</h2>
          <Link href="/admin/bookings?view=today" className="link-line text-sm">All of today</Link>
        </div>
        {scheduleStaff.length === 0 ? (
          <p className="meta border-y border-line py-10 text-center">
            No one is taking bookings yet.{" "}
            <Link href="/admin/staff" className="link-line">Add staff and their hours</Link>
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {scheduleStaff.map((person) => {
              const theirs = todaysServices.filter((s) => s.staff_id === person.id);
              return (
                <div key={person.id} className="bg-warm-white p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-medium">{person.name}</p>
                    {theirs.length > 0 && <p className="meta text-xs tabular-nums">{theirs.length} today</p>}
                  </div>
                  <p className="meta text-xs">{person.role}</p>
                  {theirs.length === 0 ? (
                    <p className="meta mt-5 text-sm">Nothing booked.</p>
                  ) : (
                    <ol className="mt-5 space-y-4">
                      {theirs.map((s) => {
                        const when = timing(s);
                        const a = s.booking;
                        return (
                        <li
                          key={s.key}
                          className={cn(
                            "border-l-2 pl-3",
                            when === "now" ? "border-espresso" : "border-champagne",
                            when === "done" && "border-line text-ink-muted",
                          )}
                        >
                          <p className="flex items-center gap-2 text-sm tabular-nums">
                            {formatTime(toNepal(s.starts_at).time)} – {formatTime(toNepal(s.ends_at).time)}
                            {when === "now" && a.status === "confirmed" && (
                              <span className="rounded-[2px] bg-champagne/25 px-1.5 text-[0.6875rem] font-medium text-espresso">In progress</span>
                            )}
                          </p>
                          <p>{s.service_name}</p>
                          <p className="meta text-sm">
                            {a.customer_name}
                            {a.items.length > 1 && <span> · {s.position} of {a.items.length}</span>}
                          </p>
                          {a.status !== "confirmed" && <div className="mt-1"><StatusBadge status={a.status} /></div>}
                        </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="title">Coming up</h2>
          <Link href="/admin/bookings" className="link-line text-sm">All bookings</Link>
        </div>
        {comingUp.length === 0 ? (
          <p className="meta border-y border-line py-10 text-center">No bookings in the next week yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {comingUp
              .slice(0, 8)
              .map((a) => {
                const local = toNepal(a.starts_at);
                return (
                  <li key={a.id} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-6">
                    <span className="tabular-nums">{formatDateLong(local.date).split(",")[0]}, {formatTime(local.time)}</span>
                    <span>
                      {a.items.map((i) => i.service_name).join(" + ")}{" "}
                      <span className="meta">for {a.customer_name}</span>
                    </span>
                    <span className="meta">{[...new Set(a.items.map((i) => i.staff_name))].join(", ")}</span>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </>
  );
}
