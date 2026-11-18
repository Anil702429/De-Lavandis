import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdmin } from "./admin-auth";
import { getAdminClient } from "./supabase/admin";

export type ActionResult = { ok: true } | { ok: false; message: string };

export const failure = (message: string): ActionResult => ({ ok: false, message });
export const SAVE_FAILED = "That didn't save. Try again in a moment.";

/**
 * Every admin server action and loader starts here. Server actions are public
 * endpoints, so the page's own login check does not protect them.
 */
export async function openGate(): Promise<SupabaseClient | ActionResult> {
  if (!(await isAdmin())) {
    return failure("Your session has ended. Reload the page and sign in again.");
  }
  return getAdminClient() ?? failure("Supabase isn't connected. Check the keys in .env.local.");
}

export function isFailure(value: SupabaseClient | ActionResult): value is ActionResult {
  return "ok" in value;
}
