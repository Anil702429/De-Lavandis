"use server";

import { z } from "zod";
import { BOOKING_ERRORS, bookingRequestSchema } from "@/lib/booking";
import { getPublicClient } from "@/lib/supabase/public";

export type SlotsResult = { ok: true; slots: string[] } | { ok: false; message: string };

export type Confirmation = {
  reference: string;
  service_name: string;
  date: string;
  time: string;
  duration_min: number;
  price_npr: number;
};

export type BookingResult =
  | { ok: true; confirmation: Confirmation }
  | { ok: false; code: string; message: string };

const NOT_CONNECTED = "Online booking isn't connected yet. Please call the salon.";

const slotsInput = z.object({
  serviceId: z.string().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/** Free start times for a service on a date, computed by the database from staff schedules. */
export async function getAvailableSlots(serviceId: string, date: string): Promise<SlotsResult> {
  const parsed = slotsInput.safeParse({ serviceId, date });
  if (!parsed.success) return { ok: false, message: "Choose a service and a date." };

  const supabase = getPublicClient();
  if (!supabase) return { ok: false, message: NOT_CONNECTED };

  const { data, error } = await supabase.rpc("available_slots", {
    p_service_id: parsed.data.serviceId,
    p_date: parsed.data.date,
  });
  if (error) {
    console.error("Could not load availability:", error.message);
    return { ok: false, message: "Availability couldn't load. Try again in a moment." };
  }
  return { ok: true, slots: (data as { slot_time: string }[]).map((row) => row.slot_time) };
}

/**
 * Reserves the slot. The database function re-checks everything, takes a lock for the
 * date, assigns a free specialist and inserts the appointment in one transaction.
 */
export async function bookAppointment(input: unknown): Promise<BookingResult> {
  const parsed = bookingRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid_details", message: parsed.error.issues[0].message };
  }

  const supabase = getPublicClient();
  if (!supabase) return { ok: false, code: "not_connected", message: NOT_CONNECTED };

  const { data, error } = await supabase.rpc("book_appointment", {
    p_service_id: parsed.data.service_id,
    p_date: parsed.data.date,
    p_time: parsed.data.time,
    p_name: parsed.data.customer_name,
    p_phone: parsed.data.customer_phone,
  });

  if (error) {
    const code = error.message in BOOKING_ERRORS ? error.message : "unknown";
    if (code === "unknown") console.error("Could not book:", error.message);
    return {
      ok: false,
      code,
      message: BOOKING_ERRORS[code] ?? "The booking didn't go through. Please try again.",
    };
  }
  return { ok: true, confirmation: data as Confirmation };
}
