import "server-only";

import { getCurrentAdmin, type AdminRole, type AdminUser } from "./admin-auth";
import { getAdminDb, type Db } from "./db";

export type ActionResult = { ok: true } | { ok: false; message: string };

export const failure = (message: string): ActionResult => ({ ok: false, message });
export const SAVE_FAILED = "That didn't save. Try again in a moment.";
export const OWNER_ONLY = "Only an owner can change this.";

/**
 * Every admin server action and loader starts here. Server actions are public
 * endpoints, so the page's own sign-in check does not protect them. Pass
 * { role: "owner" } for anything staff accounts may not do.
 */
export async function openGate(options: { role?: AdminRole } = {}): Promise<Db | ActionResult> {
  const user = await getCurrentAdmin();
  if (!user) return failure("Your session has ended. Reload the page and sign in again.");
  if (options.role === "owner" && user.role !== "owner") return failure(OWNER_ONLY);
  return getAdminDb() ?? failure("The database isn't connected. Check DATABASE_URL_ADMIN in .env.local.");
}

/** Like openGate, but also returns who is signed in. */
export async function openGateAs(options: { role?: AdminRole } = {}): Promise<{ db: Db; user: AdminUser } | ActionResult> {
  const gate = await openGate(options);
  if (isFailure(gate)) return gate;
  return { db: gate, user: (await getCurrentAdmin())! };
}

export function isFailure<T extends object>(value: T | ActionResult): value is ActionResult {
  return "ok" in value;
}
