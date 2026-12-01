"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import type { AdminAppointment, AdminAppointmentItem } from "@/lib/admin-data";
import { formatDateLong, formatTime, nowInNepal, toNepal } from "@/lib/booking";
import { formatBs } from "@/lib/nepali-date";
import { normalizePhone, telHref } from "@/lib/phone";
import { formatDuration, formatNpr } from "@/lib/services";
import { AppointmentActions } from "./appointment-actions";
import { PaymentCell } from "./payment-cell";
import { DemoTag, StatusBadge } from "./ui";

type Row = AdminAppointment & { local: { date: string; time: string } };

const SOURCE_LABELS = { online: "Online", walk_in: "Walk-in", phone: "By phone" } as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Consecutive appointments on the same day, in the order they arrived. */
function byDay(rows: Row[]) {
  const days: { date: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const last = days.at(-1);
    if (last?.date === row.local.date) last.rows.push(row);
    else days.push({ date: row.local.date, rows: [row] });
  }
  return days;
}

/** Every service in a booking, in order: its own time, specialist, and price. */
function ServiceLines({ items }: { items: AdminAppointmentItem[] }) {
  if (items.length === 0) return <span className="meta">No services recorded</span>;
  return (
    <ol className="space-y-1.5">
      {items.map((item) => (
        <li key={item.position} className="sm:grid sm:grid-cols-[9.5rem_1fr] sm:gap-x-3">
          <span className="meta block text-sm tabular-nums">
            {formatTime(toNepal(item.starts_at).time)}–{formatTime(toNepal(item.ends_at).time)}
          </span>
          <span>
            {item.service_name} <span className="meta">with {item.staff_name}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

const totalLine = (a: AdminAppointment) =>
  `${formatNpr(a.price_npr)} · ${formatDuration(a.duration_min)}${a.items.length > 1 ? ` · ${a.items.length} services` : ""}`;

function dayLabel(date: string, today: string) {
  const long = `${formatDateLong(date)} · ${formatBs(date, { year: false })}`;
  return date === today ? `Today, ${long}` : long;
}

export function AppointmentsTable({
  appointments,
  emptyText,
  total,
  query: serverQuery = "",
  canVoid = false,
}: {
  appointments: AdminAppointment[];
  emptyText: string;
  /** Owners can void a wrongly recorded payment. */
  canVoid?: boolean;
  /** Bookings matching on every page (the list shows one page). */
  total?: number;
  /** The search the server applied (from the address). */
  query?: string;
}) {
  const [query, setQuery] = useState(serverQuery);
  const today = nowInNepal().date;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Rows on this page filter as you type; a moment later the server searches every page.
  const search = (text: string) => {
    setQuery(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (text.trim()) next.set("q", text.trim());
      else next.delete("q");
      next.delete("page");
      startSearch(() => router.replace(`${pathname}?${next}`, { scroll: false }));
    }, 350);
  };

  const all = useMemo(() => appointments.map((a) => ({ ...a, local: toNepal(a.starts_at) })), [appointments]);

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return all;
    // Match phone numbers only for phone-like searches (a reference's digits aren't a phone).
    const digits = /^[\d\s+()-]+$/.test(text) ? normalizePhone(text) : "";
    return all.filter(
      (a) =>
        a.customer_name.toLowerCase().includes(text) ||
        a.reference.toLowerCase().includes(text) ||
        (digits !== "" && normalizePhone(a.customer_phone).includes(digits)),
    );
  }, [all, query]);

  const days = useMemo(() => byDay(rows), [rows]);

  if (appointments.length === 0 && !serverQuery && !query) {
    return <p className="meta border-y border-line py-12 text-center">{emptyText}</p>;
  }
  const count = total ?? appointments.length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <label htmlFor="appointment-search" className="sr-only">Search by name, phone or reference</label>
          <Input
            id="appointment-search"
            type="search"
            placeholder="Name, phone or reference"
            value={query}
            onChange={(e) => search(e.target.value)}
            className="pl-11"
          />
        </div>
        <p role="status" aria-live="polite" className="meta text-sm tabular-nums" aria-busy={searching || undefined}>
          {searching
            ? "Searching…"
            : serverQuery
              ? `${plural(count, "booking")} match “${serverQuery}”`
              : count > appointments.length
                ? `${plural(count, "booking")} in all`
                : `${plural(count, "booking")} over ${plural(days.length, "day")}`}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="border-y border-line py-12 text-center">
          <p className="meta">No bookings match &ldquo;{query.trim()}&rdquo;.</p>
          <button type="button" onClick={() => search("")} className="link-line mt-3 text-sm">
            Clear search
          </button>
        </div>
      ) : (
        <>
          {/* Phones and tablets: a list per day. */}
          <div className="space-y-8 lg:hidden">
            {days.map((day) => (
              <section key={day.date} aria-labelledby={`day-m-${day.date}`}>
                <h2
                  id={`day-m-${day.date}`}
                  className="sticky top-0 z-10 -mx-5 flex items-baseline justify-between border-b border-espresso bg-ivory/95 px-5 py-2.5 backdrop-blur-sm sm:-mx-8 sm:px-8"
                >
                  <span className="font-medium">{dayLabel(day.date, today)}</span>
                  <span className="meta text-sm tabular-nums">{plural(day.rows.length, "booking")}</span>
                </h2>
                <ul className="divide-y divide-line">
                  {day.rows.map((a) => (
                    <li key={a.id} className="py-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="font-medium tabular-nums">
                            {formatTime(a.local.time)} – {formatTime(toNepal(a.ends_at).time)}
                          </p>
                          <div className="mt-2">
                            <ServiceLines items={a.items} />
                          </div>
                        </div>
                        <div className="text-right">
                          <StatusBadge status={a.status} />
                          {a.cancelled_by === "customer" && <p className="meta mt-1 text-xs">by the customer</p>}
                        </div>
                      </div>
                      <p className="mt-2">
                        {a.customer_name}{" "}
                        <a href={telHref(a.customer_phone)} className="text-ink-muted underline underline-offset-4">
                          {a.customer_phone}
                        </a>
                      </p>
                      <p className="meta mt-1 flex items-center gap-2 text-sm">
                        {a.reference} · {totalLine(a)}{a.source !== "online" && <> · {SOURCE_LABELS[a.source]}</>} {a.is_demo && <DemoTag />}
                      </p>
                      <div className="mt-2"><PaymentCell booking={a} canVoid={canVoid} /></div>
                      <div className="mt-4">
                        <AppointmentActions
                          id={a.id}
                          status={a.status}
                          services={a.items.length}
                          date={a.local.date}
                          label={`${a.customer_name}, ${formatTime(a.local.time)}`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="hidden lg:block">
            <table className="w-full text-left text-[0.9375rem]">
              <thead>
                <tr className="text-sm text-ink-muted">
                  <th scope="col" className="w-24 py-3 pr-4 font-normal">Time</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Client</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Treatments and specialists</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Total</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Status</th>
                  <th scope="col" className="py-3 font-normal"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              {days.map((day) => (
                <tbody key={day.date} className="divide-y divide-line">
                  <tr className="border-b border-espresso">
                    <th colSpan={6} scope="colgroup" className="pt-8 pb-2.5 text-left font-normal">
                      <span className="font-medium">{dayLabel(day.date, today)}</span>
                      <span className="meta ml-3 text-sm tabular-nums">{plural(day.rows.length, "booking")}</span>
                    </th>
                  </tr>
                  {day.rows.map((a) => (
                    <tr
                      key={a.id}
                      className={`align-top transition-colors hover:bg-warm-white ${a.status === "cancelled" ? "text-ink-muted" : ""}`}
                    >
                      <td className="py-4 pr-4 whitespace-nowrap tabular-nums">
                        <span className="block">{formatTime(a.local.time)}</span>
                        <span className="meta text-sm">to {formatTime(toNepal(a.ends_at).time)}</span>
                      </td>
                      <td className="py-4 pr-4">
                        <span className="block">{a.customer_name}</span>
                        <a href={telHref(a.customer_phone)} className="meta underline-offset-4 hover:underline">{a.customer_phone}</a>
                        <span className="meta mt-0.5 flex items-center gap-2 text-xs">{a.reference}{a.source !== "online" && <> · {SOURCE_LABELS[a.source]}</>} {a.is_demo && <DemoTag />}</span>
                      </td>
                      <td className="py-4 pr-4"><ServiceLines items={a.items} /></td>
                      <td className="py-4 pr-4 whitespace-nowrap tabular-nums">
                        <span className="block">{formatNpr(a.price_npr)}</span>
                        <span className="meta text-sm">{formatDuration(a.duration_min)}</span>
                        <div className="mt-1.5"><PaymentCell booking={a} canVoid={canVoid} /></div>
                      </td>
                      <td className="py-4 pr-4">
                        <StatusBadge status={a.status} />
                        {a.cancelled_by === "customer" && <span className="meta mt-1 block text-xs">by the customer</span>}
                      </td>
                      <td className="py-4">
                        <AppointmentActions
                          id={a.id}
                          status={a.status}
                          services={a.items.length}
                          date={a.local.date}
                          label={`${a.customer_name}, ${formatTime(a.local.time)}`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </>
      )}
    </div>
  );
}
