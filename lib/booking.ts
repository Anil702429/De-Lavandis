import { z } from "zod";

export const TIMEZONE = "Asia/Kathmandu";

export const APPOINTMENT_STATUSES = [
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

/** The salon's current date ("YYYY-MM-DD") and time ("HH:MM"), whatever timezone the server is in. */
export function nowInNepal() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

/** Calendar arithmetic on "YYYY-MM-DD" strings, free of timezone drift. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function utcDate(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

export function formatDateLong(date: string) {
  return utcDate(date).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function formatDateShort(date: string) {
  return utcDate(date).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function dayParts(date: string) {
  const d = utcDate(date);
  return {
    weekday: d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" }),
    day: d.getUTCDate(),
    month: d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" }),
  };
}

/** "13:30" or "13:30:00" → "1:30 PM". */
export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "HH:MM" plus some minutes, as "HH:MM" (same day; bookings never cross midnight). */
export function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** A stored timestamp, expressed as the salon's local date and time. */
export function toNepal(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

export const PHONE_PATTERN = /^\+?[0-9][0-9 -]{6,16}$/;

export const customerSchema = z.object({
  customer_name: z
    .string()
    .trim()
    .min(2, "Enter your full name")
    .max(100, "Use 100 characters or fewer"),
  customer_phone: z
    .string()
    .trim()
    .regex(PHONE_PATTERN, "Enter a valid phone number"),
});

/** Most services one booking can hold. The database enforces the same limit. */
export const MAX_SERVICES = 5;

/** Service ids in the order they'll be performed: at least one, no repeats. */
export const serviceIdsSchema = z
  .array(z.string().min(1).max(80))
  .min(1, "Choose at least one treatment")
  .max(MAX_SERVICES, `Choose up to ${MAX_SERVICES} treatments`)
  .refine((ids) => new Set(ids).size === ids.length, "Each treatment can be chosen once");

export const bookingRequestSchema = customerSchema.extend({
  service_ids: serviceIdsSchema,
  // Honeypot: hidden from people; anything typed here marks the request as a bot.
  website: z.string().max(500).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a time"),
  // Agreement to the booking terms and privacy policy, required to book online.
  consent: z.boolean().refine((v) => v, "Please agree to the booking terms and privacy policy"),
});

export type BookingRequest = z.infer<typeof bookingRequestSchema>;

/** Messages for the error codes raised by the book_appointment database function. */
export const BOOKING_ERRORS: Record<string, string> = {
  invalid_details: "Check your name and phone number, then try again.",
  not_accepting: "We aren't taking online bookings right now. Please call the salon.",
  salon_closed: "The salon is closed that day. Choose another date.",
  service_unavailable: "That service is no longer offered online. Choose another one.",
  slot_unavailable:
    "That time has just been taken. Choose another time below.",
  too_many_bookings:
    "This number already has the most upcoming bookings we take online. Please call the salon to book more.",
  rate_limited: "Too many attempts from this connection. Please wait a few minutes and try again.",
  not_found: "We couldn't find a booking for this link. Check that you copied all of it.",
  not_active: "This booking is no longer active, so it can't be changed here.",
  too_late: "It's too close to your appointment to change it online. Please call the salon.",
};
