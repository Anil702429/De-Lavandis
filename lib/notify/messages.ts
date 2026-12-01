// The text messages customers receive. Short and plain, so each usually fits in one or
// two SMS parts. No markup: providers send exactly this text.

export type MessageKind = "confirmation" | "reminder" | "moved" | "cancelled";

export type MessageData = {
  salonName: string;
  salonPhone: string;
  reference: string;
  /** "YYYY-MM-DD" and "HH:MM", in salon time. */
  date: string;
  time: string;
  services: string[];
  /** The customer's private change-or-cancel link, when known (confirmations only). */
  link?: string | null;
  /** The public site's address, for "book again", when configured. */
  site?: string | null;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Tue 3 Dec, 2:30 PM" */
export function when(date: string, time: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const [h, m] = time.split(":").map(Number);
  const clock = `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${clock}`;
}

const what = (services: string[]) =>
  services.length <= 2 ? services.join(" + ") : `${services[0]} + ${services.length - 1} more`;

export function renderMessage(kind: MessageKind, d: MessageData): string {
  const at = when(d.date, d.time);
  switch (kind) {
    case "confirmation":
      return [
        `${d.salonName}: you're booked for ${what(d.services)}, ${at}. Ref ${d.reference}.`,
        d.link ? `Change or cancel: ${d.link}` : `To change it, call ${d.salonPhone}.`,
      ].join(" ");
    case "reminder":
      return `${d.salonName}: a reminder of your ${what(d.services)}, ${at}. Ref ${d.reference}. To change it, call ${d.salonPhone}.`;
    case "moved":
      return `${d.salonName}: your booking ${d.reference} has moved to ${at}. Questions? Call ${d.salonPhone}.`;
    case "cancelled":
      return [
        `${d.salonName}: your booking ${d.reference} for ${at} is cancelled.`,
        d.site ? `Book again: ${d.site}/book` : `To book again, call ${d.salonPhone}.`,
      ].join(" ");
  }
}

/** A phone number with all but the last 3 digits hidden, for logs. */
export const maskPhone = (phone: string) => phone.replace(/\d(?=(?:\D*\d){3})/g, "•");
