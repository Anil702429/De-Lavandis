"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { PHONE_PATTERN } from "@/lib/booking";

const settingsSchema = z
  .object({
    salon_name: z.string().trim().min(2, "Enter the salon name").max(60),
    tagline: z.string().trim().min(2, "Enter a tagline").max(80),
    phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid phone number"),
    open_time: z.string().regex(/^\d{2}:\d{2}$/),
    close_time: z.string().regex(/^\d{2}:\d{2}$/),
    slot_interval_min: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    booking_window_days: z.number().int().min(1).max(90),
    max_upcoming_per_phone: z.number().int().min(1, "At least 1").max(20, "At most 20"),
    change_cutoff_hours: z.number().int().min(0, "0 or more").max(72, "At most 72 hours"),
  })
  .refine((s) => s.close_time > s.open_time, "Closing time must be after opening time");

export type SettingsInput = z.infer<typeof settingsSchema>;

// Columns the dashboard may change. Only these names can ever reach the SQL text.
const EDITABLE = [
  "salon_name",
  "tagline",
  "phone",
  "open_time",
  "close_time",
  "slot_interval_min",
  "booking_window_days",
  "max_upcoming_per_phone",
  "change_cutoff_hours",
  "accepting_bookings",
] as const;
type Editable = (typeof EDITABLE)[number];

async function save(values: Partial<Record<Editable, unknown>>): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;

  const columns = EDITABLE.filter((column) => column in values);
  if (columns.length === 0) return failure(SAVE_FAILED);
  const assignments = columns.map((column, i) => `${column} = $${i + 1}`).join(", ");
  const { data, error } = await gate.query(
    `update settings set ${assignments} where id = 1 returning id`,
    columns.map((column) => values[column]),
  );
  if (error || !data?.length) {
    if (error) console.error("Could not save settings:", error.message);
    return failure(SAVE_FAILED);
  }
  // Name, tagline, phone and hours appear across every public page.
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateSettings(input: SettingsInput): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  return save(parsed.data);
}

export async function setAcceptingBookings(accepting: boolean): Promise<ActionResult> {
  return save({ accepting_bookings: accepting === true });
}
