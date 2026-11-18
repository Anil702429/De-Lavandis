import "server-only";

import { isFailure, openGate } from "./admin-gate";
import type { AppointmentStatus } from "./booking";
import { normalizeSettings, SETTINGS_COLUMNS, type SalonSettings } from "./settings";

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
  staff_id: string;
  service: { name: string } | null;
  staff: { name: string } | null;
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

const APPOINTMENT_COLUMNS =
  "id, reference, customer_name, customer_phone, starts_at, ends_at, status, price_npr, duration_min, is_demo, staff_id, service:services(name), staff:staff(name)";

/** Appointments starting in [fromIso, toIso), oldest first unless `newestFirst`. */
export async function getAppointments(
  fromIso: string,
  toIso: string,
  options: { status?: AppointmentStatus; newestFirst?: boolean } = {},
) {
  const supabase = await client();
  if (!supabase) return null;
  let query = supabase
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .gte("starts_at", fromIso)
    .lt("starts_at", toIso)
    .order("starts_at", { ascending: !options.newestFirst })
    .limit(1000);
  if (options.status) query = query.eq("status", options.status);
  const { data, error } = await query;
  if (error) console.error("Could not load appointments:", error.message);
  return error ? null : (data as unknown as AdminAppointment[]);
}

export async function getAdminServices() {
  const supabase = await client();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("services")
    .select("id, name, category, description, price_npr, duration_min, active, sort_order")
    .order("sort_order")
    .order("name");
  if (error) console.error("Could not load services:", error.message);
  return error ? null : (data as AdminService[]);
}

export async function getAdminStaff() {
  const supabase = await client();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("staff")
    .select("id, name, role, active, is_demo, sort_order, staff_services(service_id), staff_hours(weekday, start_time, end_time)")
    .order("sort_order")
    .order("name");
  if (error) console.error("Could not load staff:", error.message);
  if (error) return null;
  return (data as AdminStaff[]).map((person) => ({
    ...person,
    staff_hours: person.staff_hours.map((h) => ({
      weekday: h.weekday,
      start_time: h.start_time.slice(0, 5),
      end_time: h.end_time.slice(0, 5),
    })),
  }));
}

export async function getAdminSettings() {
  const supabase = await client();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("settings")
    .select(SETTINGS_COLUMNS)
    .eq("id", 1)
    .maybeSingle();
  if (error) console.error("Could not load settings:", error.message);
  return error || !data ? null : normalizeSettings(data as SalonSettings);
}

/** "YYYY-MM-DD" in Nepal → the UTC instant its day starts. Nepal is UTC+05:45, no DST. */
export function nepalDayStartIso(date: string) {
  return new Date(`${date}T00:00:00+05:45`).toISOString();
}
