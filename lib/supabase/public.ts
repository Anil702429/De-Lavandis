import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseUrlIsSet = /^https?:\/\//.test(url);

/** Returns null until real values replace the placeholders in .env.local. */
export function getPublicClient(): SupabaseClient | null {
  if (!supabaseUrlIsSet || !anonKey || anonKey.startsWith("your-")) return null;
  return createClient(url, anonKey, { auth: { persistSession: false } });
}
