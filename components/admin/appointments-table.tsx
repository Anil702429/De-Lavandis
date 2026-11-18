"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import type { AdminAppointment } from "@/lib/admin-data";
import { formatDateShort, formatTime, toNepal } from "@/lib/booking";
import { normalizePhone, telHref } from "@/lib/phone";
import { formatNpr } from "@/lib/services";
import { AppointmentActions } from "./appointment-actions";
import { DemoTag, StatusBadge } from "./ui";

export function AppointmentsTable({
  appointments,
  emptyText,
}: {
  appointments: AdminAppointment[];
  emptyText: string;
}) {
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return appointments;
    const digits = normalizePhone(text);
    return appointments.filter(
      (a) =>
        a.customer_name.toLowerCase().includes(text) ||
        a.reference.toLowerCase().includes(text) ||
        (digits !== "" && normalizePhone(a.customer_phone).includes(digits)),
    );
  }, [appointments, query]);

  return (
    <div>
      <div className="relative mb-6 max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
        <label htmlFor="appointment-search" className="sr-only">Search by name, phone or reference</label>
        <Input
          id="appointment-search"
          type="search"
          placeholder="Name, phone or reference"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-11"
        />
      </div>

      {rows.length === 0 ? (
        <p className="meta py-10">{appointments.length === 0 ? emptyText : "No bookings match that search."}</p>
      ) : (
        <>
          {/* Phones and tablets: one entry per booking. */}
          <ul className="divide-y divide-line border-y border-line lg:hidden">
            {rows.map((a) => {
              const local = toNepal(a.starts_at);
              return (
                <li key={a.id} className="py-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium">{formatDateShort(local.date)}, {formatTime(local.time)}</p>
                      <p className="mt-1">{a.service?.name} <span className="meta">with {a.staff?.name}</span></p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                  <p className="mt-2">
                    {a.customer_name}{" "}
                    <a href={telHref(a.customer_phone)} className="underline underline-offset-4">{a.customer_phone}</a>
                  </p>
                  <p className="meta mt-1 flex items-center gap-2">{a.reference} {a.is_demo && <DemoTag />}</p>
                  <div className="mt-4"><AppointmentActions id={a.id} status={a.status} /></div>
                </li>
              );
            })}
          </ul>

          <div className="hidden lg:block">
            <table className="w-full text-left text-[0.9375rem]">
              <thead>
                <tr className="border-b border-espresso text-sm text-ink-muted">
                  <th scope="col" className="py-3 pr-4 font-normal">When</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Client</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Treatment</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Specialist</th>
                  <th scope="col" className="py-3 pr-4 font-normal">Status</th>
                  <th scope="col" className="py-3 font-normal"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => {
                  const local = toNepal(a.starts_at);
                  return (
                    <tr key={a.id} className="align-top transition-colors hover:bg-warm-white">
                      <td className="py-4 pr-4 whitespace-nowrap">
                        <span className="block">{formatDateShort(local.date)}</span>
                        <span className="meta">{formatTime(local.time)}</span>
                      </td>
                      <td className="py-4 pr-4">
                        <span className="block">{a.customer_name}</span>
                        <a href={telHref(a.customer_phone)} className="meta underline-offset-4 hover:underline">{a.customer_phone}</a>
                        <span className="meta mt-0.5 flex items-center gap-2 text-xs">{a.reference} {a.is_demo && <DemoTag />}</span>
                      </td>
                      <td className="py-4 pr-4">
                        <span className="block">{a.service?.name}</span>
                        <span className="meta">{formatNpr(a.price_npr)}</span>
                      </td>
                      <td className="py-4 pr-4">{a.staff?.name}</td>
                      <td className="py-4 pr-4"><StatusBadge status={a.status} /></td>
                      <td className="py-4"><AppointmentActions id={a.id} status={a.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
