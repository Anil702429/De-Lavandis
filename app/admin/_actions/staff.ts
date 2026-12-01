"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure, isFailure, openGate, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";

const personSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(60),
  role: z.string().trim().max(60),
});

const hoursSchema = z
  .array(
    z
      .object({
        weekday: z.number().int().min(0).max(6),
        start_time: z.string().regex(/^\d{2}:\d{2}$/),
        end_time: z.string().regex(/^\d{2}:\d{2}$/),
      })
      .refine((h) => h.end_time > h.start_time, "Finish time must be after start time"),
  )
  .max(7)
  .refine((rows) => new Set(rows.map((r) => r.weekday)).size === rows.length, "Each day once");

// Availability is computed live from the database, so only the dashboard needs refreshing.
const refresh = () => revalidatePath("/admin", "layout");

export async function addStaff(input: { name: string; role: string }): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = personSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);

  const { error } = await gate.query("insert into staff (name, role) values ($1, $2)", [
    parsed.data.name,
    parsed.data.role,
  ]);
  if (error) {
    console.error("Could not add staff:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export async function updateStaff(
  id: string,
  input: { name: string; role: string; active: boolean },
): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = personSchema.extend({ active: z.boolean() }).safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return failure(parsed.success ? SAVE_FAILED : parsed.error.issues[0].message);
  }

  const { data, error } = await gate.query(
    "update staff set name = $1, role = $2, active = $3 where id = $4 returning id",
    [parsed.data.name, parsed.data.role, parsed.data.active, id],
  );
  if (error || !data?.length) {
    if (error) console.error("Could not update staff:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export async function setStaffServices(id: string, serviceIds: string[]): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = z
    .object({ id: z.uuid(), serviceIds: z.array(z.string().min(1).max(80)).max(100) })
    .safeParse({ id, serviceIds });
  if (!parsed.success) return failure(SAVE_FAILED);

  // One function call, so the whole set is replaced in a single transaction.
  const { error } = await gate.query("select admin_set_staff_services($1::uuid, $2::text[])", [
    parsed.data.id,
    parsed.data.serviceIds,
  ]);
  if (error) {
    console.error("Could not save staff services:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}

export async function setStaffHours(
  id: string,
  hours: { weekday: number; start_time: string; end_time: string }[],
): Promise<ActionResult> {
  const gate = await openGate({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = hoursSchema.safeParse(hours);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  if (!z.uuid().safeParse(id).success) return failure(SAVE_FAILED);

  const { error } = await gate.query("select admin_set_staff_hours($1::uuid, $2::jsonb)", [
    id,
    JSON.stringify(parsed.data),
  ]);
  if (error) {
    console.error("Could not save staff hours:", error.message);
    return failure(SAVE_FAILED);
  }
  refresh();
  return { ok: true };
}
