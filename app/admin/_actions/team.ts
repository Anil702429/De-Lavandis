"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { endSessions } from "@/lib/admin-auth";
import { failure, isFailure, openGateAs, SAVE_FAILED, type ActionResult } from "@/lib/admin-gate";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";

const LAST_OWNER = "There must always be at least one active owner. Make someone else an owner first.";
const refresh = () => revalidatePath("/admin", "layout");

const newMemberSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  role: z.enum(["owner", "staff"]),
  password: z.string(),
});

/** Owner only: adds a person with a temporary password they should change after signing in. */
export async function addTeamMember(input: z.input<typeof newMemberSchema>): Promise<ActionResult> {
  const gate = await openGateAs({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = newMemberSchema.safeParse(input);
  if (!parsed.success) return failure(parsed.error.issues[0].message);
  const problem = passwordProblem(parsed.data.password, parsed.data.email);
  if (problem) return failure(problem);

  const { error } = await gate.db.query(
    "insert into admin_users (name, email, role, password_hash) values ($1, $2, $3, $4)",
    [parsed.data.name, parsed.data.email, parsed.data.role, await hashPassword(parsed.data.password)],
  );
  if (error) return failure(error.code === "23505" ? "Someone already uses that email address." : SAVE_FAILED);
  refresh();
  return { ok: true };
}

const idSchema = z.uuid();

/** Owner only: change someone's role, or turn their access off or back on. */
export async function updateTeamMember(id: string, change: { role?: "owner" | "staff"; active?: boolean }): Promise<ActionResult> {
  const gate = await openGateAs({ role: "owner" });
  if (isFailure(gate)) return gate;
  const parsed = z.object({ id: idSchema, role: z.enum(["owner", "staff"]).optional(), active: z.boolean().optional() })
    .safeParse({ id, ...change });
  if (!parsed.success) return failure(SAVE_FAILED);
  if (parsed.data.id === gate.user.id && (parsed.data.active === false || parsed.data.role === "staff")) {
    return failure("You can't remove your own owner access. Ask another owner to do it.");
  }

  const { data, error } = await gate.db.query(
    `update admin_users set role = coalesce($2, role), active = coalesce($3, active),
       failed_attempts = case when $3 then 0 else failed_attempts end,
       locked_until = case when $3 then null else locked_until end
     where id = $1 returning id`,
    [parsed.data.id, parsed.data.role ?? null, parsed.data.active ?? null],
  );
  if (error) return failure(error.message === "last_owner" ? LAST_OWNER : SAVE_FAILED);
  if (!data.length) return failure("That person no longer exists.");
  // Access removed or reduced: end their sessions so it takes effect at once.
  if (parsed.data.active === false || parsed.data.role === "staff") await endSessions(parsed.data.id);
  refresh();
  return { ok: true };
}

/** Owner only: set a new temporary password for someone, unlock them, and sign them out everywhere. */
export async function resetTeamPassword(id: string, password: string): Promise<ActionResult> {
  const gate = await openGateAs({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!idSchema.safeParse(id).success) return failure(SAVE_FAILED);
  const problem = passwordProblem(password);
  if (problem) return failure(problem);
  const { data, error } = await gate.db.query(
    `update admin_users set password_hash = $2, password_changed_at = now(), failed_attempts = 0, locked_until = null
      where id = $1 returning id`,
    [id, await hashPassword(password)],
  );
  if (error || !data.length) return failure(SAVE_FAILED);
  await endSessions(id, { keepCurrent: id === gate.user.id });
  refresh();
  return { ok: true };
}

/** Owner only: sign someone out on every device. */
export async function signOutEverywhere(id: string): Promise<ActionResult> {
  const gate = await openGateAs({ role: "owner" });
  if (isFailure(gate)) return gate;
  if (!idSchema.safeParse(id).success) return failure(SAVE_FAILED);
  await endSessions(id, { keepCurrent: id === gate.user.id });
  refresh();
  return { ok: true };
}

/** Anyone signed in: change their own password. Other sessions are ended. */
export async function changeOwnPassword(current: string, next: string): Promise<ActionResult> {
  const gate = await openGateAs();
  if (isFailure(gate)) return gate;
  const { data } = await gate.db.query<{ password_hash: string }>("select password_hash from admin_users where id = $1", [gate.user.id]);
  if (!data?.[0] || !(await verifyPassword(current, data[0].password_hash))) return failure("Your current password isn't right.");
  const problem = passwordProblem(next, gate.user.email);
  if (problem) return failure(problem);
  if (next === current) return failure("Choose a password different from your current one.");
  const { error } = await gate.db.query(
    "update admin_users set password_hash = $2, password_changed_at = now() where id = $1",
    [gate.user.id, await hashPassword(next)],
  );
  if (error) return failure(SAVE_FAILED);
  await endSessions(gate.user.id, { keepCurrent: true });
  return { ok: true };
}
