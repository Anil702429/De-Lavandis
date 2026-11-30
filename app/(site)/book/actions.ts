"use server";

import { z } from "zod";
import { BOOKING_ERRORS, bookingRequestSchema, serviceIdsSchema } from "@/lib/booking";
import { getPublicDb } from "@/lib/db";

export type SlotsResult = { ok: true; slots: string[] } | { ok: false; message: string };

/** One service in a confirmed booking, with the specialist the database assigned. */
export type ConfirmedService = {
  service_id: string;
  service_name: string;
  staff_name: string;
  start: string; // "HH:MM"
  end: string; // "HH:MM"
  duration_min: number;
  price_npr: number;
};

export type Confirmation = {
  reference: string;
  service_name: string; // all services, joined with " + "
  date: string;
  time: string; // start of the first service
  end_time: string; // end of the last service
  duration_min: number; // total
  price_npr: number; // total
  items: ConfirmedService[];
};

export type BookingResult =
  | { ok: true; confirmation: Confirmation }
  | { ok: false; code: string; message: string };

const NOT_CONNECTED = "Online booking isn't connected yet. Please call the salon.";

const slotsInput = z.object({
  serviceIds: serviceIdsSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * Start times at which every chosen service, one after another, can be given a
 * qualified, free specialist. Computed by the database for the whole sequence.
 */
export async function getAvailableSlots(serviceIds: string[], date: string): Promise<SlotsResult> {
  const parsed = slotsInput.safeParse({ serviceIds, date });
  if (!parsed.success) return { ok: false, message: "Choose your treatments and a date." };

  const db = getPublicDb();
  if (!db) return { ok: false, message: NOT_CONNECTED };

  const { data, error } = await db.query<{ slot_time: string }>(
    "select slot_time from available_slots_multi($1::text[], $2::date)",
    [parsed.data.serviceIds, parsed.data.date],
  );
  if (error) {
    console.error("Could not load availability:", error.message);
    return { ok: false, message: "Availability couldn't load. Try again in a moment." };
  }
  return { ok: true, slots: data.map((row) => row.slot_time) };
}

/**
 * Reserves the whole booking. The database function re-checks everything, takes the
 * lock for the date, assigns a specialist to each service in turn and inserts the
 * booking and its services in one transaction: all of it, or none of it.
 */
export async function bookAppointment(input: unknown): Promise<BookingResult> {
  const parsed = bookingRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid_details", message: parsed.error.issues[0].message };
  }

  const db = getPublicDb();
  if (!db) return { ok: false, code: "not_connected", message: NOT_CONNECTED };

  const { data, error } = await db.query<{ result: Confirmation }>(
    "select book_appointment_multi($1::text[], $2::date, $3::text, $4::text, $5::text) as result",
    [
      parsed.data.service_ids,
      parsed.data.date,
      parsed.data.time,
      parsed.data.customer_name,
      parsed.data.customer_phone,
    ],
  );

  if (error) {
    const code = error.message in BOOKING_ERRORS ? error.message : "unknown";
    if (code === "unknown") console.error("Could not book:", error.message);
    return {
      ok: false,
      code,
      message: BOOKING_ERRORS[code] ?? "The booking didn't go through. Please try again.",
    };
  }
  return { ok: true, confirmation: data[0].result };
}
