import { formatTime } from "./booking";
import { getPublicClient } from "./supabase/public";

export type SalonSettings = {
  salon_name: string;
  tagline: string;
  phone: string;
  open_time: string; // "HH:MM"
  close_time: string; // "HH:MM"
  slot_interval_min: number;
  booking_window_days: number;
  accepting_bookings: boolean;
};

export const defaultSettings: SalonSettings = {
  salon_name: "De Lavandis",
  tagline: "Your beauty, our passion.",
  phone: "981-8571406",
  open_time: "11:00",
  close_time: "20:00",
  slot_interval_min: 30,
  booking_window_days: 30,
  accepting_bookings: true,
};

export const SETTINGS_COLUMNS =
  "salon_name, tagline, phone, open_time, close_time, slot_interval_min, booking_window_days, accepting_bookings";

/** Postgres returns times as "HH:MM:SS"; the app works in "HH:MM". */
export function normalizeSettings(row: SalonSettings): SalonSettings {
  return {
    ...row,
    open_time: row.open_time.slice(0, 5),
    close_time: row.close_time.slice(0, 5),
  };
}

/** Public pages still render with the defaults if Supabase can't be reached. */
export async function getSettings(): Promise<SalonSettings> {
  const supabase = getPublicClient();
  if (!supabase) return defaultSettings;

  const { data, error } = await supabase
    .from("settings")
    .select(SETTINGS_COLUMNS)
    .eq("id", 1)
    .maybeSingle();

  if (error) console.error("Could not load settings:", error.message);
  return data ? normalizeSettings(data as SalonSettings) : defaultSettings;
}

export function formatOpeningHours(settings: SalonSettings) {
  return `${formatTime(settings.open_time)} – ${formatTime(settings.close_time)}`;
}
