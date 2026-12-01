"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGateAs, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { PAYMENT_METHODS } from "@/lib/payments";

// Payments taken at the salon. Anyone signed in can record one; only an owner can void a
// wrong one. Nothing is ever edited or deleted (the database enforces that too).

const paymentSchema = z.object({
  amount_npr: z.number().int("Enter a whole number of rupees").min(1, "Enter an amount").max(10_000_000, "That amount looks too high"),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS, ...(keyof typeof PAYMENT_METHODS)[]]),
  note: z.string().trim().max(120, "Use 120 characters or fewer"),
});

export async function recordPayment(appointmentId: string, input: z.input<typeof paymentSchema>): Promise<ActionResult> {
  const gate = await openGateAs();
  if (isFailure(gate)) return gate;
  if (!z.uuid().safeParse(appointmentId).success) return failure(SAVE_FAILED);
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  const d = parsed.data;
  const { data, error } = await gate.db.query(
    `insert into payments (appointment_id, amount_npr, method, note, recorded_by)
     select a.id, $2, $3, $4, $5 from appointments a
      where a.id = $1 and a.status in ('confirmed', 'completed')
     returning id`,
    [appointmentId, d.amount_npr, d.method, d.note, gate.user.id],
  );
  if (error) {
    console.error("Could not record payment:", error.message);
    return failure(SAVE_FAILED);
  }
  if (!data?.length) return failure("Payments can only be taken for confirmed or completed bookings.");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function voidPayment(paymentId: string): Promise<ActionResult> {
  const gate = await openGateAs({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!z.uuid().safeParse(paymentId).success) return failure(SAVE_FAILED);
  const { data, error } = await gate.db.query(
    "update payments set voided_at = now(), voided_by = $2 where id = $1 and voided_at is null returning id",
    [paymentId, gate.user.id],
  );
  if (error || !data?.length) {
    if (error) console.error("Could not void payment:", error.message);
    return failure("That payment couldn't be voided. It may have been voided already.");
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
