import "server-only";

import { getAdminDb } from "./db";
import type { PaymentMethod } from "./payments";

// Owner reports for a range of days [from, to] (inclusive, salon dates). Bookings count by
// their appointment date; money received counts by the day it was paid.

export type Report = {
  byStatus: { status: "confirmed" | "completed" | "cancelled" | "no_show"; n: number; value: number }[];
  cancelledBy: { customer: number; salon: number };
  received: { method: PaymentMethod; n: number; amount: number }[];
  outstanding: { n: number; amount: number };
  services: { name: string; n: number; value: number }[];
  staff: { name: string; n: number; minutes: number; value: number; no_shows: number }[];
  sources: { source: "online" | "walk_in" | "phone"; n: number }[];
  /** Live bookings by weekday (0 = Sunday) and starting hour. */
  busy: { weekday: number; hour: number; n: number }[];
};

const RANGE = `(a.starts_at at time zone 'Asia/Kathmandu')::date between $1::date and $2::date`;

export async function getReport(from: string, to: string): Promise<Report | null> {
  const db = getAdminDb();
  if (!db) return null;
  const q = <T>(sql: string) => db.query<T>(sql, [from, to]);
  const results = await Promise.all([
    q<Report["byStatus"][number]>(`select status, count(*)::int n, coalesce(sum(price_npr), 0)::int value
                                     from appointments a where ${RANGE} group by status`),
    q<{ who: string | null; n: number }>(`select cancelled_by as who, count(*)::int n from appointments a
                                            where ${RANGE} and status = 'cancelled' group by cancelled_by`),
    q<Report["received"][number]>(`select method, count(*)::int n, sum(amount_npr)::int amount from payments p
                                     where (p.created_at at time zone 'Asia/Kathmandu')::date between $1::date and $2::date
                                       and p.voided_at is null group by method order by amount desc`),
    q<Report["outstanding"]>(`select count(*)::int n, coalesce(sum(a.price_npr - paid), 0)::int amount
                                from (select a.*, coalesce((select sum(amount_npr) from payments p where p.appointment_id = a.id and p.voided_at is null), 0) paid
                                        from appointments a where ${RANGE} and a.status = 'completed') a
                               where a.price_npr > paid`),
    q<Report["services"][number]>(`select sv.name, count(*)::int n, sum(i.price_npr)::int value
                                     from appointment_items i join appointments a on a.id = i.appointment_id join services sv on sv.id = i.service_id
                                    where ${RANGE} and a.status in ('confirmed', 'completed') group by sv.name order by n desc, sv.name`),
    q<Report["staff"][number]>(`select st.name,
                                      count(*) filter (where a.status in ('confirmed', 'completed'))::int n,
                                      coalesce(sum(i.duration_min) filter (where a.status in ('confirmed', 'completed')), 0)::int minutes,
                                      coalesce(sum(i.price_npr) filter (where a.status in ('confirmed', 'completed')), 0)::int value,
                                      count(*) filter (where a.status = 'no_show')::int no_shows
                                  from appointment_items i join appointments a on a.id = i.appointment_id join staff st on st.id = i.staff_id
                                 where ${RANGE} group by st.name, st.sort_order order by st.sort_order, st.name`),
    q<Report["sources"][number]>(`select source, count(*)::int n from appointments a
                                    where ${RANGE} and status <> 'cancelled' group by source order by n desc`),
    q<Report["busy"][number]>(`select extract(dow from a.starts_at at time zone 'Asia/Kathmandu')::int as weekday,
                                      extract(hour from a.starts_at at time zone 'Asia/Kathmandu')::int as "hour", count(*)::int as n
                                 from appointments a where ${RANGE} and status <> 'cancelled' group by 1, 2`),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    console.error("Could not build the report:", failed.error.message);
    return null;
  }
  const [byStatus, cancelled, received, outstanding, services, staff, sources, busy] = results.map((r) => r.data!) as [
    Report["byStatus"], { who: string | null; n: number }[], Report["received"], Report["outstanding"][],
    Report["services"], Report["staff"], Report["sources"], Report["busy"],
  ];
  return {
    byStatus,
    cancelledBy: {
      customer: cancelled.find((c) => c.who === "customer")?.n ?? 0,
      salon: cancelled.filter((c) => c.who !== "customer").reduce((n, c) => n + c.n, 0),
    },
    received,
    outstanding: outstanding[0] ?? { n: 0, amount: 0 },
    services,
    staff,
    sources,
    busy,
  };
}

/** One row per booking in the range, for a spreadsheet. */
export async function getReportRows(from: string, to: string) {
  const db = getAdminDb();
  if (!db) return null;
  const { data, error } = await db.query<Record<string, string | number | null>>(
    `select to_char(a.starts_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD') as date,
            to_char(a.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as time,
            a.reference, a.customer_name as customer, a.customer_phone as phone,
            (select string_agg(sv.name || ' (' || st.name || ')', '; ' order by i.position)
               from appointment_items i join services sv on sv.id = i.service_id join staff st on st.id = i.staff_id
              where i.appointment_id = a.id) as treatments,
            a.status, coalesce(a.cancelled_by, '') as cancelled_by, a.source, a.price_npr,
            coalesce((select sum(p.amount_npr) from payments p where p.appointment_id = a.id and p.voided_at is null), 0)::int as paid_npr,
            coalesce((select string_agg(distinct p.method, '; ') from payments p where p.appointment_id = a.id and p.voided_at is null), '') as paid_by
       from appointments a
      where ${RANGE}
      order by a.starts_at, a.reference`,
    [from, to],
  );
  if (error) console.error("Could not export bookings:", error.message);
  return error ? null : data;
}
