import { getPublicClient } from "./supabase/public";

export type Service = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_npr: number;
  duration_min: number;
};

export const CATEGORY_ORDER = ["Hair", "Skin", "Lashes", "Spa"];

export const CATEGORY_INTROS: Record<string, string> = {
  Hair: "Cuts and finishing for every hair type.",
  Skin: "Facials and waxing for clear, comfortable skin.",
  Lashes: "Extensions applied to suit your natural lashes.",
  Spa: "Full-body treatments to slow down and recover.",
};

// Mirrors the seed rows in supabase/schema.sql, used only if Supabase can't be reached.
const fallbackServices: Service[] = [
  { id: "haircut", name: "Haircut", category: "Hair", price_npr: 500, duration_min: 30, description: "Precision cuts for all hair types, styled to your preference." },
  { id: "facial", name: "Facial", category: "Skin", price_npr: 1500, duration_min: 60, description: "Deep cleansing, exfoliation and hydration for a glowing complexion." },
  { id: "face-waxing", name: "Face Waxing", category: "Skin", price_npr: 800, duration_min: 30, description: "Smooth, gentle waxing finished with soothing aftercare." },
  { id: "eye-lash-extensions", name: "Eye Lash Extensions", category: "Lashes", price_npr: 700, duration_min: 45, description: "Natural-looking extensions, in 500 or 700 count." },
  { id: "spa-body-massage", name: "Spa / Body Massage", category: "Spa", price_npr: 2000, duration_min: 60, description: "A relaxing full-body massage with essential oils." },
];

/** Active services, in the owner's chosen order. */
export async function getServices(): Promise<Service[]> {
  const supabase = getPublicClient();
  if (!supabase) return fallbackServices;

  const { data, error } = await supabase
    .from("services")
    .select("id, name, category, description, price_npr, duration_min")
    .eq("active", true)
    .order("sort_order")
    .order("name");

  if (error) {
    console.error("Could not load services:", error.message);
    return fallbackServices;
  }
  return data;
}

export function groupByCategory<T extends { category: string | null }>(services: T[]) {
  const groups = new Map<string, T[]>();
  for (const service of services) {
    const key = service.category?.trim() || "Other";
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  const rank = (name: string) => {
    const i = CATEGORY_ORDER.indexOf(name);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([category, items]) => ({ category, services: items }));
}

export function formatNpr(amount: number) {
  return `NPR ${amount.toLocaleString("en-US")}`;
}

export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}
