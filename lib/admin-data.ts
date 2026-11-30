import "server-only";

import { isFailure, openGate } from "./admin-gate";
import type { AppointmentStatus } from "./booking";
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
  items: AdminAppointmentItem[];
};

export type AdminService = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_npr: number;
  duration_min: number;
  active: boolean;
  sort_order: number;
};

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
};

/** Every loader returns null on failure, so the page can say what went wrong. */
async function client() {
  const gate = await openGate();
  return isFailure(gate) ? null : gate;
}

// One row per booking, with its services (in order) as a JSON list.
const APPOINTMENT_SELECT = `
  select a.id, a.reference, a.customer_name, a.customer_phone, a.starts_at, a.ends_at,
         a.status, a.price_npr, a.duration_min, a.is_demo,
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

export async function getAdminServices() {
  const db = await client();
  if (!db) return null;
  const { data, error } = await db.query<AdminService>(
    `select id, name, category, description, price_npr, duration_min, active, sort_order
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
                        from staff_hours h where h.staff_id = st.id), '[]'::json) as staff_hours
       from staff st
      order by st.sort_order, st.name`,
  );
  if (error) {
    console.error("Could not load staff:", error.message);
    return null;
  }
  return data;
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
