"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { runOutbox, type OutboxResult } from "@/lib/notify/outbox";
import { getSender } from "@/lib/notify/providers";

// Text-message settings, owner only. Turning messages on affects bookings from then on:
// nothing is queued for earlier ones.

const refresh = () => revalidatePath("/admin/settings");

export async function setMessagesEnabled(enabled: boolean): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (enabled === true && !getSender()) return failure("Connect a text message provider first. The README explains how.");
  const { error } = await gate.query("update settings set notifications_enabled = $1 where id = 1", [enabled === true]);
  if (error) {
    console.error("Could not save message settings:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export async function setReminderHours(hours: number): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = z.number().int().min(1, "At least 1 hour").max(72, "At most 72 hours").safeParse(hours);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  const { error } = await gate.query("update settings set reminder_hours = $1 where id = 1", [parsed.data]);
  if (error) {
    console.error("Could not save message settings:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export type SendNowResult = { ok: true; result: OutboxResult } | { ok: false; message: string };

/** Sends whatever is due now, instead of waiting for the next scheduled run. */
export async function sendDueMessages(): Promise<SendNowResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return { ok: false, message: gate.ok ? SAVE_FAILED : gate.message };
  const result = await runOutbox(50);
  refresh();
  return { ok: true, result };
}
