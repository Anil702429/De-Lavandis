"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { addDays, nowInNepal } from "@/lib/booking";

// Salon closures and staff days off: whole days, owner only. Existing bookings on those
// days are never cancelled automatically; the dashboard lists them so the salon can call.

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

const spanSchema = z
  .object({ starts_on: dateSchema, ends_on: dateSchema, text: z.string().trim().max(80, "Use 80 characters or fewer") })
  .refine((d) => d.ends_on >= d.starts_on, { message: "The last day can't be before the first", path: ["ends_on"] })
  .refine((d) => d.ends_on >= nowInNepal().date, { message: "Those days have already passed", path: ["ends_on"] })
  .refine((d) => d.ends_on <= addDays(nowInNepal().date, 730), { message: "Choose days within the next two years", path: ["ends_on"] })
  .refine((d) => d.ends_on <= addDays(d.starts_on, 90), { message: "Add at most 90 days at a time", path: ["ends_on"] });

export type SpanInput = { starts_on: string; ends_on: string; text: string };

const idSchema = z.string().uuid();

// Closures change the public booking calendar; days off only change the dashboard.
const refreshAll = () => revalidatePath("/", "layout");
const refreshAdmin = () => revalidatePath("/admin", "layout");

export async function addClosure(input: SpanInput): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = spanSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  const d = parsed.data;
  const { error } = await gate.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $2, $3)", [d.starts_on, d.ends_on, d.text]);
  if (error) {
    console.error("Could not add closure:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshAll();
  return { ok: true };
}

export async function removeClosure(id: string): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!idSchema.safeParse(id).success) return failure(SAVE_FAILED);
  const { data, error } = await gate.query("delete from salon_closures where id = $1 returning id", [id]);
  if (error || !data?.length) {
    if (error) console.error("Could not remove closure:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshAll();
  return { ok: true };
}

export async function addTimeOff(staffId: string, input: SpanInput): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!idSchema.safeParse(staffId).success) return failure(SAVE_FAILED);
  const parsed = spanSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  const d = parsed.data;
  const { error } = await gate.query(
    "insert into staff_time_off (staff_id, starts_on, ends_on, note) values ($1, $2, $3, $4)",
    [staffId, d.starts_on, d.ends_on, d.text],
  );
  if (error) {
    console.error("Could not add time off:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshAdmin();
  return { ok: true };
}

export async function removeTimeOff(id: string): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!idSchema.safeParse(id).success) return failure(SAVE_FAILED);
  const { data, error } = await gate.query("delete from staff_time_off where id = $1 returning id", [id]);
  if (error || !data?.length) {
    if (error) console.error("Could not remove time off:", error.message);
    return failure(SAVE_FAILED);
  }
  refreshAdmin();
  return { ok: true };
}
