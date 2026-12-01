"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import type { Confirmation } from "@/app/(site)/book/actions";
import { sendSoon } from "@/lib/notify/outbox";
import { APPOINTMENT_STATUSES, BOOKING_ERRORS, customerSchema, serviceIdsSchema, type AppointmentStatus } from "@/lib/booking";

export async function setAppointmentStatus(
  id: string,
  status: AppointmentStatus,
): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;

  const parsed = z
    .object({ id: z.uuid(), status: z.enum(APPOINTMENT_STATUSES) })
    .safeParse({ id, status });
  if (!parsed.success) return failure("That booking couldn't be updated.");

  const { data, error } = await gate.query(
    "update appointments set status = $1 where id = $2 returning id",
    [parsed.data.status, parsed.data.id],
  );

  if (error) {
    // Restoring a cancelled booking can collide with one made since.
    if (error.code === "23P01") {
      return failure("Another booking now holds this specialist's time, so it can't be restored.");
    }
    console.error("Could not update appointment:", error.message);
    return failure(SAVE_FAILED);
  }
  if (!data?.length) return failure("That booking no longer exists.");

  revalidatePath("/admin", "layout");
  sendSoon();
  return { ok: true };
}

// ---- Walk-ins, phone bookings and moving bookings ---------------------------------------
// The database applies every rule (opening hours, closed days, specialists' hours and days
// off, buffers, overlaps); these actions validate, call it and translate its errors.

const SALON_ERRORS: Record<string, string> = {
  ...BOOKING_ERRORS,
  slot_unavailable: "That time isn't free any more. Choose another.",
  service_unavailable: "One of those services no longer exists.",
  not_found: "That booking no longer exists.",
  not_active: "Only confirmed bookings can be moved.",
};
const salonFailure = (code: string) => failure(SALON_ERRORS[code] ?? SAVE_FAILED);

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Choose a time");

export type SlotsResult = { ok: true; slots: string[] } | { ok: false; message: string };

/** Times the salon can book: for new services, or (with appointmentId) for moving that booking. */
export async function getSalonSlots(serviceIds: string[], date: string, appointmentId?: string): Promise<SlotsResult> {
  const gate = await openGate();
  if (isFailure(gate)) return { ok: false, message: gate.ok ? SAVE_FAILED : gate.message };
  const ids = appointmentId ? { success: true as const, data: [] as string[] } : serviceIdsSchema.safeParse(serviceIds);
  if (!ids.success || !dateSchema.safeParse(date).success || (appointmentId && !z.uuid().safeParse(appointmentId).success)) {
    return { ok: false, message: "Choose the services and a date." };
  }
  const { data, error } = await gate.query<{ slot_time: string }>(
    "select slot_time from admin_slots($1::text[], $2::date, $3::uuid)",
    [ids.data, date, appointmentId ?? null],
  );
  if (error) {
    console.error("Could not load salon slots:", error.message);
    return { ok: false, message: "Times couldn't load. Try again." };
  }
  return { ok: true, slots: data.map((r) => r.slot_time) };
}

const salonBookingSchema = customerSchema.extend({
  service_ids: serviceIdsSchema,
  date: dateSchema,
  time: timeSchema,
  source: z.enum(["walk_in", "phone"]),
});
export type SalonBookingInput = z.infer<typeof salonBookingSchema>;
export type SalonBookingResult = { ok: true; confirmation: Confirmation } | { ok: false; message: string };

export async function createSalonBooking(input: SalonBookingInput): Promise<SalonBookingResult> {
  const gate = await openGate();
  if (isFailure(gate)) return { ok: false, message: gate.ok ? SAVE_FAILED : gate.message };
  const parsed = salonBookingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const d = parsed.data;
  const { data, error } = await gate.query<{ r: Confirmation }>(
    "select admin_book_appointment($1::text[], $2::date, $3::text, $4::text, $5::text, $6::text) as r",
    [d.service_ids, d.date, d.time, d.customer_name, d.customer_phone, d.source],
  );
  if (error) {
    if (!(error.message in SALON_ERRORS)) console.error("Could not make salon booking:", error.message);
    return { ok: false, message: SALON_ERRORS[error.message] ?? SAVE_FAILED };
  }
  revalidatePath("/admin", "layout");
  sendSoon();
  return { ok: true, confirmation: data[0].r };
}

export async function moveAppointment(id: string, date: string, time: string): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;
  if (!z.uuid().safeParse(id).success || !dateSchema.safeParse(date).success || !timeSchema.safeParse(time).success) {
    return failure("Choose a date and a time.");
  }
  const { error } = await gate.query("select admin_move_appointment($1::uuid, $2::date, $3::text)", [id, date, time]);
  if (error) {
    if (!(error.message in SALON_ERRORS)) console.error("Could not move booking:", error.message);
    return salonFailure(error.message);
  }
  revalidatePath("/admin", "layout");
  sendSoon();
  return { ok: true };
}
