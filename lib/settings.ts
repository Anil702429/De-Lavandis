import { formatTime } from "./booking";

export type SalonSettings = {
  salon_name: string;
  tagline: string;
  phone: string;
  open_time: string; // "HH:MM"
  close_time: string; // "HH:MM"
  slot_interval_min: number;
  booking_window_days: number;
  max_upcoming_per_phone: number;
  change_cutoff_hours: number;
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
  max_upcoming_per_phone: 3,
  change_cutoff_hours: 2,
  accepting_bookings: true,
};

export const SETTINGS_COLUMNS =
  "salon_name, tagline, phone, open_time, close_time, slot_interval_min, booking_window_days, accepting_bookings, max_upcoming_per_phone, change_cutoff_hours";

/** Postgres returns times as "HH:MM:SS"; the app works in "HH:MM". */
export function normalizeSettings(row: SalonSettings): SalonSettings {
  return {
    ...row,
    open_time: row.open_time.slice(0, 5),
    close_time: row.close_time.slice(0, 5),
  };
}


export function formatOpeningHours(settings: SalonSettings) {
  return `${formatTime(settings.open_time)} – ${formatTime(settings.close_time)}`;
}
