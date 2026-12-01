import "server-only";

import { isFailure, openGate } from "./admin-gate";
import type { AppointmentStatus } from "./booking";
import type { PaymentMethod } from "./payments";
import { normalizeSettings, SETTINGS_COLUMNS, type SalonSettings } from "./settings";

/** One service within a booking, with its own specialist and times. */
export type AdminAppointmentItem = {
  position: number;
  service_name: string;
  staff_id: string;
  staff_name: string;
  starts_at: string;
  ends_at: string;
  price_npr: number;
  duration_min: number;
};

/** One customer booking. Times, price and length are for the whole booking. */
export type AdminAppointment = {
  id: string;
  reference: string;
  customer_name: string;
  customer_phone: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  price_npr: number;
  duration_min: number;
  is_demo: boolean;
  cancelled_by: "customer" | "salon" | null;
  source: "online" | "walk_in" | "phone";
  items: AdminAppointmentItem[];
  /** Payments recorded for it, oldest first, including voided ones. */
  payments: { id: string; amount_npr: number; method: PaymentMethod; note: string; voided: boolean }[];
};

export type AdminService = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_npr: number;
  duration_min: number;
  buffer_min: number;
  active: boolean;
  sort_order: number;
};

/** A confirmed booking that falls on a closed day or a specialist's day off. */
export type AffectedBooking = { reference: string; customer_name: string; customer_phone: string; starts_at: string };

export type AdminClosure = { id: string; starts_on: string; ends_on: string; reason: string; affected: AffectedBooking[] };
export type AdminTimeOff = { id: string; starts_on: string; ends_on: string; note: string; affected: AffectedBooking[] };

export type StaffHours = { weekday: number; start_time: string; end_time: string };

export type AdminStaff = {
  id: string;
  name: string;
  role: string;
  active: boolean;
  is_demo: boolean;
  sort_order: number;
  staff_services: { service_id: string }[];
  staff_hours: StaffHours[];
  time_off: AdminTimeOff[];
};

/** Every loader returns null on failure, so the page can say what went wrong. */
async function client() {
  const gate = await openGate();
  return isFailure(gate) ? null : gate;
}

const NEPAL_TODAY = "(now() at time zone 'Asia/Kathmandu')::date";

/** SQL for the upcoming confirmed bookings between alias.starts_on and alias.ends_on that match `where`. */
const affected = (where: string, alias: string) => `
  coalesce((select json_agg(json_build_object(
                     'reference', a.reference, 'customer_name', a.customer_name,
                     'customer_phone', a.customer_phone, 'starts_at', a.starts_at) order by a.starts_at)
              from appointments a
             where a.status = 'confirmed'
               and a.starts_at > now()
               and (a.starts_at at time zone 'Asia/Kathmandu')::date between ${alias}.starts_on and ${alias}.ends_on
               and ${where}), '[]'::json)`;

// One row per booking, with its services (in order) as a JSON list.
const APPOINTMENT_SELECT = `
  select a.id, a.reference, a.customer_name, a.customer_phone, a.starts_at, a.ends_at,
         a.status, a.price_npr, a.duration_min, a.is_demo, a.cancelled_by, a.source,
         coalesce((select json_agg(json_build_object('id', p.id, 'amount_npr', p.amount_npr, 'method', p.method,
                                                     'note', p.note, 'voided', p.voided_at is not null) order by p.created_at)
                     from payments p where p.appointment_id = a.id), '[]'::json) as payments,
         coalesce((
           select json_agg(json_build_object(
                    'position', i.position,
                    'service_name', sv.name,
                    'staff_id', i.staff_id,
                    'staff_name', st.name,
                    'starts_at', i.starts_at,
                    'ends_at', i.ends_at,
                    'price_npr', i.price_npr,
                    'duration_min', i.duration_min) order by i.position)
             from appointment_items i
             join services sv on sv.id = i.service_id
             join staff st on st.id = i.staff_id
            where i.appointment_id = a.id), '[]'::json) as items
    from appointments a
   where a.starts_at >= $1::timestamptz
     and a.starts_at < $2::timestamptz
     and ($3::text is null or a.status = $3::text)`;

/** Appointments starting in [fromIso, toIso), oldest first unless `newestFirst`. */
export async function getAppointments(
  fromIso: string,
  toIso: string,
  options: { status?: AppointmentStatus; newestFirst?: boolean } = {},
) {
  const db = await client();
  if (!db) return null;
  // The sort direction is one of two fixed strings, never user input.
  const order = options.newestFirst ? "desc" : "asc";
  const { data, error } = await db.query<AdminAppointment>(
    `${APPOINTMENT_SELECT} order by a.starts_at ${order} limit 1000`,
    [fromIso, toIso, options.status ?? null],
  );
  if (error) console.error("Could not load appointments:", error.message);
  return error ? null : data;
}

export const PAGE_SIZE = 50;

export type AppointmentPage = {
  rows: AdminAppointment[];
  /** Bookings matching the range, search and status. */
  total: number;
  /** Per status, in the range and search, ignoring the status filter. */
  counts: Record<AppointmentStatus, number>;
};

// Search by name or reference (any part), or by phone digits. LIKE wildcards typed by the
// user are escaped, so "%" and "_" match themselves.
const SEARCH = `
     and ($4::text is null
          or a.customer_name ilike $4 escape '\\'
          or a.reference ilike $4 escape '\\'
          or ($5::text <> '' and regexp_replace(a.customer_phone, '[^0-9]', '', 'g') like $5))`;

function searchParams(query: string) {
  const text = query.trim().slice(0, 100);
  if (!text) return [null, ""];
  const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  // Phone digits only when the search looks like a phone number, so a reference such as
  // "DL-122FAA" doesn't also match every number containing 122.
  const phoneLike = /^[\d\s+()-]+$/.test(text);
  const digits = phoneLike ? text.replace(/\D/g, "").replace(/^977(?=\d{10}$)/, "") : "";
  return [like, digits.length >= 3 ? `%${digits}%` : ""];
}

/** One page of bookings starting in [fromIso, toIso), with the total and per-status counts. */
export async function getAppointmentPage(
  fromIso: string,
  toIso: string,
  options: { status?: AppointmentStatus; newestFirst?: boolean; query?: string; page?: number } = {},
): Promise<AppointmentPage | null> {
  const db = await client();
  if (!db) return null;
  const order = options.newestFirst ? "desc" : "asc"; // one of two fixed strings
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const [like, digits] = searchParams(options.query ?? "");
  const [rows, counts] = await Promise.all([
    db.query<AdminAppointment>(
      `${APPOINTMENT_SELECT} ${SEARCH} order by a.starts_at ${order}, a.reference limit $6 offset $7`,
      [fromIso, toIso, options.status ?? null, like, digits, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    db.query<{ status: AppointmentStatus; n: number }>(
      `select a.status, count(*)::int as n
         from appointments a
        where a.starts_at >= $1::timestamptz and a.starts_at < $2::timestamptz
          and ($3::text is null or a.status = $3::text) ${SEARCH}
        group by a.status`,
      [fromIso, toIso, null, like, digits],
    ),
  ]);
  if (rows.error || counts.error) {
    console.error("Could not load appointments:", (rows.error ?? counts.error)!.message);
    return null;
  }
  const byStatus = { confirmed: 0, completed: 0, cancelled: 0, no_show: 0 } as Record<AppointmentStatus, number>;
  for (const c of counts.data) byStatus[c.status] = c.n;
  const total = options.status ? byStatus[options.status] : Object.values(byStatus).reduce((a, b) => a + b, 0);
  return { rows: rows.data, total, counts: byStatus };
}

/** One treatment on the calendar, in salon time ("HH:MM"). */
export type CalendarItem = {
  reference: string;
  customer_name: string;
  service_name: string;
  status: AppointmentStatus;
  source: "online" | "walk_in" | "phone";
  start: string;
  end: string;
  busy_until: string;
};

export type CalendarColumn = {
  id: string;
  name: string;
  role: string;
  active: boolean;
  /** Working hours that weekday, or null for a day off. */
  hours: { start: string; end: string } | null;
  /** The note of a day off covering this date, if any ("" when there's no note). */
  away: string | null;
  items: CalendarItem[];
};

export type DaySchedule = { closed: string | null; columns: CalendarColumn[] };

/** Everyone's day on one date: hours, days off and treatments. Cancelled ones are left out. */
export async function getDaySchedule(date: string): Promise<DaySchedule | null> {
  const db = await client();
  if (!db) return null;
  const { data, error } = await db.query<{ closed: string | null; columns: CalendarColumn[] | null }>(
    `with day_items as (
       select i.staff_id, a.reference, a.customer_name, sv.name as service_name, a.status, a.source,
              to_char(i.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as start,
              to_char(i.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI') as "end",
              to_char(least(i.blocked_until at time zone 'Asia/Kathmandu', $1::date + interval '1 day' - interval '1 minute'), 'HH24:MI') as busy_until,
              i.starts_at
         from appointment_items i
         join appointments a on a.id = i.appointment_id
         join services sv on sv.id = i.service_id
        where (i.starts_at at time zone 'Asia/Kathmandu')::date = $1::date
          and a.status <> 'cancelled'
     )
     select (select coalesce(nullif(c.reason, ''), 'Closed') from salon_closures c
              where $1::date between c.starts_on and c.ends_on order by c.starts_on limit 1) as closed,
            (select json_agg(json_build_object(
                      'id', st.id, 'name', st.name, 'role', st.role, 'active', st.active,
                      'hours', (select json_build_object('start', to_char(h.start_time, 'HH24:MI'), 'end', to_char(h.end_time, 'HH24:MI'))
                                  from staff_hours h where h.staff_id = st.id and h.weekday = extract(dow from $1::date)::int),
                      'away', (select o.note from staff_time_off o
                                where o.staff_id = st.id and $1::date between o.starts_on and o.ends_on limit 1),
                      'items', coalesce((select json_agg(json_build_object(
                                 'reference', d.reference, 'customer_name', d.customer_name, 'service_name', d.service_name,
                                 'status', d.status, 'source', d.source, 'start', d.start, 'end', d."end", 'busy_until', d.busy_until)
                                 order by d.starts_at) from day_items d where d.staff_id = st.id), '[]'::json)
                    ) order by st.sort_order, st.name)
               from staff st
              where st.active or exists (select 1 from day_items d where d.staff_id = st.id)) as columns`,
    [date],
  );
  if (error) {
    console.error("Could not load the day's schedule:", error.message);
    return null;
  }
  return { closed: data[0]?.closed ?? null, columns: data[0]?.columns ?? [] };
}

export type MessageLogRow = {
  id: string;
  kind: "confirmation" | "reminder" | "moved" | "cancelled";
  status: "queued" | "sending" | "sent" | "failed" | "skipped";
  to_phone: string;
  reference: string;
  customer_name: string;
  send_after: string;
  sent_at: string | null;
  last_error: string | null;
  attempts: number;
};
export type MessageOverview = {
  enabled: boolean;
  reminder_hours: number;
  waiting: number;
  recent: MessageLogRow[];
};

/** Message settings, how many are waiting, and the 30 most recent messages. */
export async function getMessageOverview(): Promise<MessageOverview | null> {
  const db = await client();
  if (!db) return null;
  const [settings, recent] = await Promise.all([
    db.query<{ enabled: boolean; reminder_hours: number; waiting: number }>(
      `select notifications_enabled as enabled, reminder_hours,
              (select count(*)::int from notifications where status in ('queued', 'sending')) as waiting
         from settings where id = 1`,
    ),
    db.query<MessageLogRow>(
      `select n.id, n.kind, n.status, n.to_phone, a.reference, a.customer_name, n.send_after, n.sent_at,
              n.last_error, n.attempts
         from notifications n join appointments a on a.id = n.appointment_id
        order by coalesce(n.sent_at, n.send_after) desc
        limit 30`,
    ),
  ]);
  if (settings.error || recent.error || !settings.data[0]) {
    if (settings.error || recent.error) console.error("Could not load messages:", (settings.error ?? recent.error)!.message);
    return null;
  }
  return { ...settings.data[0], recent: recent.data };
}

export async function getAdminServices() {
  const db = await client();
  if (!db) return null;
  const { data, error } = await db.query<AdminService>(
    `select id, name, category, description, price_npr, duration_min, buffer_min, active, sort_order
       from services
      order by sort_order, name`,
  );
  if (error) console.error("Could not load services:", error.message);
  return error ? null : data;
}

export async function getAdminStaff() {
  const db = await client();
  if (!db) return null;
  const { data, error } = await db.query<AdminStaff>(
    `select st.id, st.name, st.role, st.active, st.is_demo, st.sort_order,
            coalesce((select json_agg(json_build_object('service_id', ss.service_id) order by ss.service_id)
                        from staff_services ss where ss.staff_id = st.id), '[]'::json) as staff_services,
            coalesce((select json_agg(json_build_object(
                               'weekday', h.weekday,
                               'start_time', to_char(h.start_time, 'HH24:MI'),
                               'end_time', to_char(h.end_time, 'HH24:MI')) order by h.weekday)
                        from staff_hours h where h.staff_id = st.id), '[]'::json) as staff_hours,
            coalesce((select json_agg(json_build_object(
                               'id', o.id,
                               'starts_on', to_char(o.starts_on, 'YYYY-MM-DD'),
                               'ends_on', to_char(o.ends_on, 'YYYY-MM-DD'),
                               'note', o.note,
                               'affected', ${affected(
                                 "exists (select 1 from appointment_items i where i.appointment_id = a.id and i.staff_id = o.staff_id)",
                                 "o",
                               )}) order by o.starts_on)
                        from staff_time_off o
                       where o.staff_id = st.id and o.ends_on >= ${NEPAL_TODAY}), '[]'::json) as time_off
       from staff st
      order by st.sort_order, st.name`,
  );
  if (error) {
    console.error("Could not load staff:", error.message);
    return null;
  }
  return data;
}

/** Closures that haven't ended yet, with the bookings still on those days. */
export async function getAdminClosures() {
  const db = await client();
  if (!db) return null;
  const { data, error } = await db.query<AdminClosure>(
    `select c.id, to_char(c.starts_on, 'YYYY-MM-DD') as starts_on, to_char(c.ends_on, 'YYYY-MM-DD') as ends_on, c.reason,
            ${affected("true", "c")} as affected
       from salon_closures c
      where c.ends_on >= ${NEPAL_TODAY}
      order by c.starts_on`,
  );
  if (error) console.error("Could not load closures:", error.message);
  return error ? null : data;
}

export async function getAdminSettings() {
  const db = await client();
  if (!db) return null;
  // SETTINGS_COLUMNS is a fixed column list from lib/settings.ts, never user input.
  const { data, error } = await db.query<SalonSettings>(`select ${SETTINGS_COLUMNS} from settings where id = $1`, [1]);
  if (error) console.error("Could not load settings:", error.message);
  return error || !data[0] ? null : normalizeSettings(data[0]);
}

/** "YYYY-MM-DD" in Nepal → the UTC instant its day starts. Nepal is UTC+05:45, no DST. */
export function nepalDayStartIso(date: string) {
  return new Date(`${date}T00:00:00+05:45`).toISOString();
}
