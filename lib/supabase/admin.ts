import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrlIsSet } from "./public";

/**
 * Bypasses RLS, so it must only ever run on the server. The `server-only`
 * import makes the build fail if a client component pulls this file in.
 */
export function getAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!supabaseUrlIsSet || !key || key.startsWith("your-")) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false },
  });
}
