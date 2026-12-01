"use server";

import { headers } from "next/headers";
import { z } from "zod";
import type { Confirmation } from "@/app/(site)/book/actions";
import { BOOKING_ERRORS } from "@/lib/booking";
import { getPublicDb } from "@/lib/db";
import { sendSoon } from "@/lib/notify/outbox";
import { allowAttempt } from "@/lib/rate-limit";

// Self-service: a customer holding their booking's secret link. The database checks the
// link, the cutoff and availability; these actions only validate, rate-limit and translate.

export type ManagedItem = { service_name: string; staff_name: string; start: string; end: string; duration_min: number; price_npr: number };
export type ManagedBooking = {
  reference: string;
  customer_name: string;
  status: "confirmed" | "completed" | "cancelled" | "no_show";
  cancelled_by: "customer" | "salon" | null;
  date: string;
  time: string;
  end_time: string;
  duration_min: number;
  price_npr: number;
  cutoff_hours: number;
  can_change: boolean;
  service_ids: string[];
  items: ManagedItem[];
};

type Result<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/);
const LIMIT = Number(process.env.MANAGE_RATE_LIMIT ?? 120); // per connection per 15 minutes
const WINDOW_MS = 15 * 60 * 1000;
const UNAVAILABLE = "This can't be changed online right now. Please call the salon.";

async function allowed() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 64) || "local";
  return allowAttempt(`manage:${ip}`, LIMIT, WINDOW_MS);
}

function fail<T>(code: string): Result<T> {
  return { ok: false, code, message: BOOKING_ERRORS[code] ?? UNAVAILABLE };
}

/** The booking behind a link, or null. Used by the page itself. */
export async function loadManagedBooking(token: string): Promise<ManagedBooking | null> {
  if (!tokenSchema.safeParse(token).success) return null;
  const db = getPublicDb();
  if (!db) return null;
  const { data, error } = await db.query<{ b: ManagedBooking | null }>("select manage_booking_get($1) as b", [token]);
  if (error) console.error("Could not load managed booking:", error.message);
  return data?.[0]?.b ?? null;
}

export async function getMoveSlots(token: string, date: string): Promise<Result<string[]>> {
  if (!tokenSchema.safeParse(token).success || !dateSchema.safeParse(date).success) return fail("not_found");
  if (!(await allowed())) return fail("rate_limited");
  const db = getPublicDb();
  if (!db) return fail("unknown");
  const { data, error } = await db.query<{ slot_time: string }>("select slot_time from manage_booking_slots($1, $2::date)", [token, date]);
  if (error) return fail(error.message in BOOKING_ERRORS ? error.message : "unknown");
  return { ok: true, value: data.map((r) => r.slot_time) };
}

export async function cancelManagedBooking(token: string): Promise<Result<ManagedBooking>> {
  if (!tokenSchema.safeParse(token).success) return fail("not_found");
  if (!(await allowed())) return fail("rate_limited");
  const db = getPublicDb();
  if (!db) return fail("unknown");
  const { data, error } = await db.query<{ b: ManagedBooking }>("select manage_booking_cancel($1) as b", [token]);
  if (error) {
    if (!(error.message in BOOKING_ERRORS)) console.error("Could not cancel managed booking:", error.message);
    return fail(error.message in BOOKING_ERRORS ? error.message : "unknown");
  }
  sendSoon();
  return { ok: true, value: data[0].b };
}

export async function moveManagedBooking(token: string, date: string, time: string): Promise<Result<Confirmation>> {
  if (!tokenSchema.safeParse(token).success || !dateSchema.safeParse(date).success || !timeSchema.safeParse(time).success) {
    return fail("not_found");
  }
  if (!(await allowed())) return fail("rate_limited");
  const db = getPublicDb();
  if (!db) return fail("unknown");
  const { data, error } = await db.query<{ c: Confirmation }>("select manage_booking_reschedule($1, $2::date, $3) as c", [token, date, time]);
  if (error) {
    if (!(error.message in BOOKING_ERRORS)) console.error("Could not move managed booking:", error.message);
    return fail(error.message in BOOKING_ERRORS ? error.message : "unknown");
  }
  sendSoon();
  return { ok: true, value: data[0].c };
}
