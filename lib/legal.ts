// The privacy policy and booking terms shown at /privacy and /terms.
//
// Written to describe what this website actually does. It is a starting draft, not legal
// advice: the salon should have it checked against Nepal's Individual Privacy Act, 2075
// (2018) and its own practices before launch.
//
// When the wording changes in a way customers should agree to again, change
// POLICY_VERSION to that day's date. Each online booking records the version agreed to.
import { brand } from "./content";
import type { SalonSettings } from "./settings";

export const POLICY_VERSION = "2026-11-30";

export type LegalSection = { heading: string; paragraphs: string[]; list?: string[] };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function privacySections(s: SalonSettings): LegalSection[] {
  return [
    {
      heading: "Who we are",
      paragraphs: [
        `${s.salon_name} is a beauty salon and spa at ${brand.addressOneLine}. We decide how the details you give us are used. You can reach us about anything on this page on ${s.phone}, or at the salon.`,
      ],
    },
    {
      heading: "What we collect",
      paragraphs: ["When you book online, we keep:"],
      list: [
        "your name and mobile number;",
        "the treatments, date and time you chose, the specialist assigned to each, and the price;",
        "your booking reference, when you booked, and whether you or the salon later cancelled;",
        "the version of these terms and this policy you agreed to.",
      ],
    },
    {
      heading: "What we use it for",
      paragraphs: [
        "Only to run your appointment: to hold your time, to know who to expect, to contact you about the booking if something changes, and to keep the salon's own records of its appointments.",
        "We don't sell your details, share them for marketing, or send you promotions. If we ever want to, we'll ask you separately first.",
        `To stop misuse, one mobile number can hold at most ${plural(s.max_upcoming_per_phone, "upcoming online booking", "upcoming online bookings")}, and the website briefly remembers the network address of a connection that sends many requests. That address is kept in memory for about 15 minutes and isn't stored with your booking.`,
      ],
    },
    {
      heading: "Who can see it",
      paragraphs: [
        "The salon's own team, through a password-protected dashboard. Staff accounts see bookings; only the owner can change the salon's settings.",
        "Your details are stored in the salon's own database. The company that hosts the website runs the computers it's on, and may keep standard technical logs.",
      ],
    },
    {
      heading: "Your private booking link",
      paragraphs: [
        "Your confirmation includes a private link to see, move or cancel your booking. Anyone with it can do the same, so please don't share it. We store only a scrambled form of it, so we can't read it back or send you a copy. If you lose it, call us and we'll make the change for you.",
      ],
    },
    {
      heading: "Cookies and other sites",
      paragraphs: [
        "The public website doesn't use cookies, analytics or advertising trackers. The salon's dashboard uses one cookie to keep its team signed in.",
        "If you install the website as an app, your phone keeps a copy of its public pages so they open without a connection. Your private booking page is never kept this way.",
        "Some photos load from Unsplash, and the map on our contact page is provided by Google, which may set its own cookies when the map loads. Their own privacy policies apply.",
      ],
    },
    {
      heading: "How long we keep it",
      paragraphs: [
        "We keep booking records while they're useful for running the salon and keeping its accounts, then delete them or remove the personal details.",
      ],
    },
    {
      heading: "Your rights",
      paragraphs: [
        `You can ask us what we hold about you, ask us to correct it, or ask us to delete it, unless we need to keep it by law. Call ${s.phone} or ask at the salon; we may check that the booking is yours first.`,
      ],
    },
    {
      heading: "Changes",
      paragraphs: [
        "If we change this policy, we'll update this page and its date. Bookings keep a note of the version agreed to when they were made.",
      ],
    },
  ];
}

export function termsSections(s: SalonSettings): LegalSection[] {
  const cutoff = plural(s.change_cutoff_hours, "hour", "hours");
  return [
    {
      heading: "Booking",
      paragraphs: [
        `Online bookings can be made up to ${plural(s.booking_window_days, "day", "days")} ahead. Your booking is confirmed when you see your booking reference. Each treatment is given to a specialist trained in it; we choose who, so the times work.`,
        `One mobile number can hold up to ${plural(s.max_upcoming_per_phone, "upcoming online booking", "upcoming online bookings")}. For more, or for a group, please call us.`,
        "Please give your own name and a number we can reach you on.",
      ],
    },
    {
      heading: "Prices and payment",
      paragraphs: [
        "Prices are shown in Nepalese rupees before you book. Nothing is paid online: you pay at the salon after your treatment. If a treatment needs to change on the day, we'll agree the price with you first.",
      ],
    },
    {
      heading: "Changing or cancelling",
      paragraphs: [
        s.change_cutoff_hours > 0
          ? `Use the private link in your confirmation to move or cancel your booking, up to ${cutoff} before it starts. After that, please call us on ${s.phone}.`
          : `Use the private link in your confirmation to move or cancel your booking, up to the time it starts. You can also call us on ${s.phone}.`,
        "Moving a booking cancels the old one and gives you a new reference and a new link.",
        "Please let us know if you can't come, so someone else can have the time.",
      ],
    },
    {
      heading: "Arriving",
      paragraphs: [
        "Please arrive a few minutes early. If you're late, we'll do what we can in the time left, or offer you another time, so that the next customer isn't kept waiting.",
      ],
    },
    {
      heading: "If we need to change your booking",
      paragraphs: [
        "Occasionally a specialist is unwell or the salon must close. If so, we'll contact you on the number you gave as soon as we can, to offer another time.",
      ],
    },
    {
      heading: "Your health",
      paragraphs: [
        "Please tell your specialist before your treatment about allergies, skin conditions, pregnancy or anything else that could affect it. Some treatments may need a patch test first.",
      ],
    },
    {
      heading: "Your details",
      paragraphs: ["Our privacy policy explains what we keep when you book, and why."],
    },
  ];
}
