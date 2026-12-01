import Link from "next/link";
import { AdminPageHeader, LoadError, OwnerOnly, Stat } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentAdmin } from "@/lib/admin-auth";
import { addDays, formatDateLong, nowInNepal, STATUS_LABELS } from "@/lib/booking";
import { formatBs } from "@/lib/nepali-date";
import { PAYMENT_METHODS } from "@/lib/payments";
import { getReport } from "@/lib/reports";
import { formatNpr } from "@/lib/services";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reports" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SOURCE = { online: "Online", walk_in: "Walk-in", phone: "By phone" } as const;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");
const hours = (min: number) => `${(min / 60).toFixed(min % 60 ? 1 : 0)} h`;

function presets(today: string) {
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const nextMonthStart = `${addDays(monthStart, 32).slice(0, 8)}01`;
  return [
    { label: "This month", from: monthStart, to: addDays(nextMonthStart, -1) },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
    { label: "Last 30 days", from: addDays(today, -29), to: today },
    { label: "Next 30 days", from: today, to: addDays(today, 29) },
  ];
}

/** A single-measure bar beside its number: one hue, anchored at the start, rounded end. */
function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="block h-2 w-full max-w-48 bg-sand/70" aria-hidden="true">
      <span className="block h-full rounded-r-[4px] bg-espresso/80" style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await getCurrentAdmin();
  if (user?.role !== "owner") {
    return (
      <>
        <AdminPageHeader title="Reports" />
        <OwnerOnly what="reports" />
      </>
    );
  }
  const params = await searchParams;
  const today = nowInNepal().date;
  const options = presets(today);
  let from = DATE.test(params.from ?? "") ? params.from! : options[0].from;
  let to = DATE.test(params.to ?? "") ? params.to! : options[0].to;
  if (to < from) [from, to] = [to, from];
  if (to > addDays(from, 366)) to = addDays(from, 366);

  const report = await getReport(from, to);
  const query = new URLSearchParams({ from, to });

  const header = (
    <AdminPageHeader title="Reports" description={`${formatDateLong(from)} to ${formatDateLong(to)} · ${formatBs(from)} to ${formatBs(to)}`}>
      <a href={`/admin/reports/export?${query}`} className={buttonVariants({ variant: "outline", size: "sm" })} download>
        Download bookings (CSV)
      </a>
    </AdminPageHeader>
  );

  const ranges = (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <nav aria-label="Date range" className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const current = o.from === from && o.to === to;
          return (
            <Link key={o.label} href={`/admin/reports?${new URLSearchParams({ from: o.from, to: o.to })}`} aria-current={current ? "true" : undefined}
              className={cn("inline-flex h-9 items-center rounded-[2px] border px-3 text-sm", current ? "border-espresso bg-espresso text-warm-white" : "border-line hover:border-espresso/50")}>
              {o.label}
            </Link>
          );
        })}
      </nav>
      <form action="/admin/reports" className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="report-from" className="meta block text-xs">From</label>
          <Input id="report-from" name="from" type="date" defaultValue={from} className="h-9 w-[10.5rem]" />
        </div>
        <div>
          <label htmlFor="report-to" className="meta block text-xs">To</label>
          <Input id="report-to" name="to" type="date" defaultValue={to} className="h-9 w-[10.5rem]" />
        </div>
        <button type="submit" className={buttonVariants({ variant: "quiet", size: "sm" })}>Show</button>
      </form>
    </div>
  );

  if (!report) {
    return (
      <>
        {header}
        {ranges}
        <LoadError />
      </>
    );
  }

  const count = (s: string) => report.byStatus.find((x) => x.status === s)?.n ?? 0;
  const value = (s: string) => report.byStatus.find((x) => x.status === s)?.value ?? 0;
  const all = report.byStatus.reduce((n, x) => n + x.n, 0);
  const received = report.received.reduce((n, x) => n + x.amount, 0);
  const maxService = Math.max(0, ...report.services.map((s) => s.n));
  const maxStaff = Math.max(0, ...report.staff.map((s) => s.minutes));
  const maxReceived = Math.max(0, ...report.received.map((r) => r.amount));
  const liveSources = report.sources.reduce((n, s) => n + s.n, 0);

  const busyHours = [...new Set(report.busy.map((b) => b.hour))].sort((a, b) => a - b);
  const maxBusy = Math.max(0, ...report.busy.map((b) => b.n));
  const cell = (w: number, h: number) => report.busy.find((b) => b.weekday === w && b.hour === h)?.n ?? 0;

  return (
    <>
      {header}
      {ranges}

      <section aria-labelledby="money" className="mb-14">
        <h2 id="money" className="title">Money</h2>
        <div className="mt-4 grid grid-cols-2 gap-px bg-line lg:grid-cols-4" data-report-tiles>
          <Stat label="Received" unit="NPR" value={received.toLocaleString("en-US")} note="Payments recorded, by the day paid" />
          <Stat label="Completed work" unit="NPR" value={value("completed").toLocaleString("en-US")} note={`${count("completed")} bookings`} />
          <Stat label="Still to come" unit="NPR" value={value("confirmed").toLocaleString("en-US")} note={`${count("confirmed")} confirmed bookings`} />
          <Stat label="Completed but unpaid" unit="NPR" value={report.outstanding.amount.toLocaleString("en-US")} note={`${report.outstanding.n} bookings`} />
        </div>
        {report.received.length > 0 && (
          <table className="mt-6 w-full max-w-2xl text-sm" data-report-received>
            <caption className="meta mb-2 text-left">Received, by how they paid</caption>
            <tbody className="divide-y divide-line border-y border-line">
              {report.received.map((r) => (
                <tr key={r.method}>
                  <th scope="row" className="py-2 pr-4 text-left font-normal">{PAYMENT_METHODS[r.method]}</th>
                  <td className="w-1/2 py-2 pr-4"><Bar value={r.amount} max={maxReceived} /></td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNpr(r.amount)}</td>
                  <td className="meta py-2 text-right tabular-nums">{r.n} {r.n === 1 ? "payment" : "payments"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="bookings" className="mb-14">
        <h2 id="bookings" className="title">Bookings</h2>
        <div className="mt-4 grid grid-cols-2 gap-px bg-line lg:grid-cols-4" data-report-bookings>
          <Stat label="All bookings" value={all} note={`${count("confirmed")} still to come`} />
          <Stat label={STATUS_LABELS.completed} value={count("completed")} />
          <Stat label={STATUS_LABELS.cancelled} value={count("cancelled")} note={`${report.cancelledBy.customer} by customers, ${report.cancelledBy.salon} by the salon`} />
          <Stat label="No-show rate" value={pct(count("no_show"), count("no_show") + count("completed"))} note={`${count("no_show")} no-shows`} />
        </div>
        {liveSources > 0 && (
          <p className="meta mt-4 text-sm" data-report-sources>
            How they booked:{" "}
            {report.sources.map((s) => `${SOURCE[s.source]} ${s.n} (${pct(s.n, liveSources)})`).join(" · ")}
          </p>
        )}
      </section>

      <div className="mb-14 grid gap-14 lg:grid-cols-2">
        <section aria-labelledby="services">
          <h2 id="services" className="title">Treatments</h2>
          {report.services.length === 0 ? (
            <p className="meta mt-4 text-sm">No treatments in this range.</p>
          ) : (
            <table className="mt-4 w-full text-sm" data-report-services>
              <thead className="meta text-left text-xs"><tr><th className="pb-2 font-normal">Treatment</th><th className="pb-2 font-normal"><span className="sr-only">Share</span></th><th className="pb-2 text-right font-normal">Booked</th><th className="pb-2 text-right font-normal">Value</th></tr></thead>
              <tbody className="divide-y divide-line border-y border-line">
                {report.services.map((s) => (
                  <tr key={s.name}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{s.name}</th>
                    <td className="w-1/3 py-2 pr-3"><Bar value={s.n} max={maxService} /></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.n}</td>
                    <td className="py-2 text-right tabular-nums">{formatNpr(s.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-labelledby="staff">
          <h2 id="staff" className="title">Specialists</h2>
          {report.staff.length === 0 ? (
            <p className="meta mt-4 text-sm">No treatments in this range.</p>
          ) : (
            <table className="mt-4 w-full text-sm" data-report-staff>
              <thead className="meta text-left text-xs"><tr><th className="pb-2 font-normal">Name</th><th className="pb-2 font-normal"><span className="sr-only">Share</span></th><th className="pb-2 text-right font-normal">Booked time</th><th className="pb-2 text-right font-normal">Value</th><th className="pb-2 text-right font-normal">No-shows</th></tr></thead>
              <tbody className="divide-y divide-line border-y border-line">
                {report.staff.map((s) => (
                  <tr key={s.name}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{s.name}<span className="meta block text-xs">{s.n} treatments</span></th>
                    <td className="w-1/4 py-2 pr-3"><Bar value={s.minutes} max={maxStaff} /></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{hours(s.minutes)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNpr(s.value)}</td>
                    <td className="py-2 text-right tabular-nums">{s.no_shows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section aria-labelledby="busy" className="mb-6">
        <h2 id="busy" className="title">Busiest times</h2>
        <p className="meta mt-1 text-sm">Bookings starting in each hour, by day of the week. Darker is busier.</p>
        {busyHours.length === 0 ? (
          <p className="meta mt-4 text-sm">No bookings in this range.</p>
        ) : (
          <div className="-mx-5 mt-4 overflow-x-auto px-5 sm:mx-0 sm:px-0">
            <table className="border-separate border-spacing-[2px] text-xs" data-report-busy>
              <thead>
                <tr>
                  <th className="w-10" />
                  {busyHours.map((h) => (
                    <th key={h} scope="col" className="meta min-w-9 pb-1 font-normal tabular-nums">{h % 12 === 0 ? 12 : h % 12}{h < 12 ? "a" : "p"}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[0, 1, 2, 3, 4, 5, 6].map((w) => (
                  <tr key={w}>
                    <th scope="row" className="meta pr-2 text-left font-normal">{DAYS[w]}</th>
                    {busyHours.map((h) => {
                      const n = cell(w, h);
                      const level = maxBusy ? n / maxBusy : 0;
                      return (
                        <td
                          key={h}
                          title={`${DAYS[w]}, ${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}: ${n} ${n === 1 ? "booking" : "bookings"}`}
                          className={cn("h-8 min-w-9 rounded-[2px] text-center tabular-nums", n === 0 ? "bg-sand/40 text-transparent" : level > 0.4 ? "text-warm-white" : "text-espresso")}
                          style={n ? { backgroundColor: `color-mix(in oklab, var(--color-espresso) ${Math.round(12 + level * 76)}%, var(--color-warm-white))` } : undefined}
                        >
                          {n}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
