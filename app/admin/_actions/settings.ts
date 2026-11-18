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
  })
  .refine((s) => s.close_time > s.open_time, "Closing time must be after opening time");

export type SettingsInput = z.infer<typeof settingsSchema>;

async function save(values: Record<string, unknown>): Promise<ActionResult> {
  const gate = await openGate();
  if (isFailure(gate)) return gate;

  const { data, error } = await gate.from("settings").update(values).eq("id", 1).select("id");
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
