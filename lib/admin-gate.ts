import "server-only";

import { isAdmin } from "./admin-auth";
import { getAdminDb, type Db } from "./db";

export type ActionResult = { ok: true } | { ok: false; message: string };

export const failure = (message: string): ActionResult => ({ ok: false, message });
export const SAVE_FAILED = "That didn't save. Try again in a moment.";

/**
 * Every admin server action and loader starts here. Server actions are public
 * endpoints, so the page's own login check does not protect them.
 */
export async function openGate(): Promise<Db | ActionResult> {
  if (!(await isAdmin())) {
    return failure("Your session has ended. Reload the page and sign in again.");
  }
  return getAdminDb() ?? failure("The database isn't connected. Check DATABASE_URL_ADMIN in .env.local.");
}

export function isFailure(value: Db | ActionResult): value is ActionResult {
  return "ok" in value;
}
