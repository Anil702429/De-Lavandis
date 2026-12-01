import Link from "next/link";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAdminSettings, getDaySchedule, type CalendarColumn, type CalendarItem } from "@/lib/admin-data";
import { addDays, formatDateLong, formatTime, nowInNepal, STATUS_LABELS } from "@/lib/booking";
import { formatBs } from "@/lib/nepali-date";
import { cn } from "@/lib/utils";

export const metadata = { title: "Calendar" };

const PX_PER_MIN = 1.5; // a 15-minute slot is 22.5px tall
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const params = await searchParams;
  const now = nowInNepal();
  const today = now.date;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") && !Number.isNaN(Date.parse(params.date!)) ? params.date! : today;
  const [schedule, settings] = await Promise.all([getDaySchedule(date), getAdminSettings()]);

  const nav = (
    <div className="flex flex-wrap items-end gap-2">
      <Link href={`/admin/calendar?date=${addDays(date, -1)}`} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Previous day">← Previous</Link>
      {date !== today && <Link href="/admin/calendar" className={buttonVariants({ variant: "outline", size: "sm" })}>Today</Link>}
      <Link href={`/admin/calendar?date=${addDays(date, 1)}`} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Next day">Next →</Link>
      <form action="/admin/calendar" className="flex items-end gap-2">
        <label htmlFor="calendar-date" className="sr-only">Go to a date</label>
        <Input id="calendar-date" name="date" type="date" defaultValue={date} className="h-9 w-[10.5rem]" />
        <button type="submit" className={buttonVariants({ variant: "quiet", size: "sm" })}>Go</button>
      </form>
    </div>
  );

  if (!schedule || !settings) {
    return (
      <>
        <AdminPageHeader title="Calendar" />
        <LoadError />
      </>
    );
  }

  // The grid spans opening hours, stretched to fit anyone's hours or treatments outside them.
  const edges = schedule.columns.flatMap((c) => [
    ...(c.hours ? [minutes(c.hours.start), minutes(c.hours.end)] : []),
    ...c.items.flatMap((i) => [minutes(i.start), minutes(i.busy_until)]),
  ]);
  const from = Math.floor(Math.min(minutes(settings.open_time), ...edges) / 60) * 60;
  const to = Math.min(24 * 60, Math.ceil(Math.max(minutes(settings.close_time), ...edges) / 60) * 60);
  const height = (to - from) * PX_PER_MIN;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const nowMin = date === today ? minutes(now.time) : null;
  const booked = schedule.columns.reduce((n, c) => n + c.items.length, 0);
  const bookingsHref = (ref: string) =>
    `/admin/bookings?${new URLSearchParams({ view: date < today ? "past" : "upcoming", q: ref })}`;

  return (
    <>
      <AdminPageHeader
        title="Calendar"
        description="Each specialist's day: their treatments, buffer time after each, and when they aren't working."
      >
        {nav}
      </AdminPageHeader>

      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="title">
          {date === today ? `Today, ${formatDateLong(date)}` : formatDateLong(date)}
          <span className="meta ml-3 font-sans text-sm" data-bs-date>{formatBs(date)}</span>
        </h2>
        <p className="meta text-sm tabular-nums" role="status">
          {booked === 1 ? "1 treatment" : `${booked} treatments`} · {schedule.columns.length} {schedule.columns.length === 1 ? "person" : "people"}
        </p>
      </div>

      {schedule.closed && (
        <p className="mb-6 border-l-2 border-champagne bg-warm-white px-4 py-3" data-calendar-closed>
          The salon is closed: {schedule.closed}.{booked > 0 && " Treatments below were booked before it closed."}
        </p>
      )}

      {schedule.columns.length === 0 ? (
        <p className="meta border-y border-line py-12 text-center">No staff yet. Add people on the Staff page.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0" data-calendar>
          <div
            className="grid min-w-full"
            style={{ gridTemplateColumns: `3.25rem repeat(${schedule.columns.length}, minmax(9.5rem, 1fr))` }}
          >
            {/* Header row */}
            <div className="sticky left-0 z-20 bg-ivory" />
            {schedule.columns.map((c) => (
              <div key={c.id} className="border-b border-espresso px-2 pb-2">
                <p className={cn("truncate font-medium", !c.active && "text-ink-muted")}>{c.name}</p>
                <p className="meta truncate text-xs">
                  {c.away !== null
                    ? `Away${c.away ? ` · ${c.away}` : ""}`
                    : c.hours
                      ? `${formatTime(c.hours.start)} – ${formatTime(c.hours.end)}`
                      : "Day off"}
                  {!c.active && " · not taking bookings"}
                </p>
              </div>
            ))}

            {/* Time axis */}
            <div className="sticky left-0 z-20 bg-ivory" style={{ height }} aria-hidden="true">
              <div className="relative h-full">
              {hours.map((h) => (
                <span
                  key={h}
                  className="meta absolute -translate-y-1/2 text-[0.6875rem] tabular-nums"
                  style={{ top: (h - from) * PX_PER_MIN }}
                >
                  {formatTime(clock(h)).replace(":00", "")}
                </span>
              ))}
              </div>
            </div>

            {schedule.columns.map((c) => (
              <Column key={c.id} column={c} from={from} height={height} hours={hours} nowMin={nowMin} closed={!!schedule.closed} bookingsHref={bookingsHref} />
            ))}
          </div>
        </div>
      )}

      <ul className="meta mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs" aria-label="Key">
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 border-l-2 border-espresso bg-warm-white" /> Treatment</li>
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 bg-[repeating-linear-gradient(135deg,var(--color-sand)_0_3px,transparent_3px_6px)]" /> Buffer after</li>
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-5 bg-sand/60" /> Not working</li>
      </ul>
    </>
  );
}

function Column({
  column: c,
  from,
  height,
  hours,
  nowMin,
  closed,
  bookingsHref,
}: {
  column: CalendarColumn;
  from: number;
  height: number;
  hours: number[];
  nowMin: number | null;
  closed: boolean;
  bookingsHref: (ref: string) => string;
}) {
  const y = (m: number) => (m - from) * PX_PER_MIN;
  const working = c.hours && c.away === null && !closed;
  return (
    <section
      aria-label={`${c.name}'s day`}
      className="relative border-l border-line bg-sand/60"
      style={{ height }}
      data-column={c.name}
    >
      {working && (
        <div
          className="absolute inset-x-0 bg-warm-white"
          style={{ top: y(minutes(c.hours!.start)), height: (minutes(c.hours!.end) - minutes(c.hours!.start)) * PX_PER_MIN }}
        />
      )}
      {hours.map((h) => (
        <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: y(h) }} aria-hidden="true" />
      ))}
      {nowMin !== null && nowMin >= from && nowMin <= from + height / PX_PER_MIN && (
        <div className="absolute inset-x-0 z-10 border-t-2 border-danger/70" style={{ top: y(nowMin) }} aria-hidden="true" />
      )}
      <ol>
        {c.items.map((item) => (
          <Block key={`${item.reference}-${item.start}`} item={item} y={y} href={bookingsHref(item.reference)} />
        ))}
      </ol>
    </section>
  );
}

function Block({ item, y, href }: { item: CalendarItem; y: (m: number) => number; href: string }) {
  const start = minutes(item.start);
  const end = minutes(item.end);
  const busy = minutes(item.busy_until);
  const tall = (end - start) * PX_PER_MIN >= 44;
  return (
    <li>
      {busy > end && (
        <div
          className="absolute inset-x-1 bg-[repeating-linear-gradient(135deg,var(--color-sand)_0_3px,transparent_3px_6px)]"
          style={{ top: y(end), height: (busy - end) * PX_PER_MIN }}
          title="Buffer time"
          aria-hidden="true"
        />
      )}
      <Link
        href={href}
        className={cn(
          "absolute inset-x-1 z-[5] overflow-hidden border-l-2 bg-warm-white px-2 py-1 text-xs leading-snug shadow-[0_0_0_1px_var(--color-line)] transition-colors hover:bg-ivory",
          item.status === "confirmed" && "border-espresso",
          item.status === "completed" && "border-success text-ink-muted",
          item.status === "no_show" && "border-danger border-dashed text-ink-muted line-through",
        )}
        style={{ top: y(start) + 1, height: Math.max(18, (end - start) * PX_PER_MIN - 2) }}
        aria-label={`${formatTime(item.start)} to ${formatTime(item.end)}: ${item.service_name} for ${item.customer_name}, ${item.reference}, ${STATUS_LABELS[item.status]}`}
        data-block={item.reference}
      >
        <span className="block truncate font-medium">{item.service_name}</span>
        {tall && <span className="block truncate">{item.customer_name}</span>}
        {tall && (
          <span className="meta block truncate tabular-nums">
            {formatTime(item.start)}–{formatTime(item.end)}
            {item.source !== "online" && ` · ${item.source === "walk_in" ? "walk-in" : "phone"}`}
          </span>
        )}
      </Link>
    </li>
  );
}
