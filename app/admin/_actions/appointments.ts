"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { APPOINTMENT_STATUSES, type AppointmentStatus } from "@/lib/booking";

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
  return { ok: true };
}
