import Link from "next/link";
import { AdminPageHeader, LoadError, Stat, StatusBadge } from "@/components/admin/ui";
import { getAdminStaff, getAppointments, nepalDayStartIso } from "@/lib/admin-data";
import { addDays, formatDateLong, formatTime, nowInNepal, toNepal } from "@/lib/booking";
import { formatNpr } from "@/lib/services";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const today = nowInNepal().date;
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

  return (
    <>
      <AdminPageHeader title="Overview" description={formatDateLong(today)} />

      <section aria-label="Totals" className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Today" value={todays.filter((a) => live(a.status)).length} note="Booked appointments" />
        <Stat label="Next 7 days" value={upcoming.filter((a) => live(a.status)).length} note="Including today" />
        <Stat label="Booked value this month" value={formatNpr(revenue)} note="Confirmed and completed" />
        <Stat label="Cancelled or missed" value={lost} note="This month" />
      </section>

      <section className="mt-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="title">Today&apos;s schedule</h2>
          <Link href="/admin/bookings?view=today" className="link-line text-sm">All of today</Link>
        </div>
        {scheduleStaff.length === 0 ? (
          <p className="meta">Add staff and their hours to start taking bookings.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {scheduleStaff.map((person) => {
              const theirs = todays.filter((a) => a.staff_id === person.id && a.status !== "cancelled");
              return (
                <div key={person.id} className="bg-warm-white p-5">
                  <p className="font-medium">{person.name}</p>
                  <p className="meta text-xs">{person.role}</p>
                  {theirs.length === 0 ? (
                    <p className="meta mt-5 text-sm">Nothing booked.</p>
                  ) : (
                    <ol className="mt-5 space-y-4">
                      {theirs.map((a) => (
                        <li key={a.id} className="border-l-2 border-champagne pl-3">
                          <p className="text-sm tabular-nums">
                            {formatTime(toNepal(a.starts_at).time)} – {formatTime(toNepal(a.ends_at).time)}
                          </p>
                          <p>{a.service?.name}</p>
                          <p className="meta text-sm">{a.customer_name}</p>
                          {a.status !== "confirmed" && <div className="mt-1"><StatusBadge status={a.status} /></div>}
                        </li>
                      ))}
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
        {upcoming.filter((a) => a.status === "confirmed" && toNepal(a.starts_at).date > today).length === 0 ? (
          <p className="meta">No bookings in the next week yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {upcoming
              .filter((a) => a.status === "confirmed" && toNepal(a.starts_at).date > today)
              .slice(0, 8)
              .map((a) => {
                const local = toNepal(a.starts_at);
                return (
                  <li key={a.id} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-6">
                    <span className="tabular-nums">{formatDateLong(local.date).split(",")[0]}, {formatTime(local.time)}</span>
                    <span>{a.service?.name} <span className="meta">for {a.customer_name}</span></span>
                    <span className="meta">{a.staff?.name}</span>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </>
  );
}
