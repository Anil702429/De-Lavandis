"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Confirmation } from "@/app/(site)/book/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { addDays, formatDateLong, formatTime } from "@/lib/booking";
import { brand } from "@/lib/content";
import { formatBs } from "@/lib/nepali-date";
import { stagger } from "@/lib/motion";
import { formatDuration, formatNpr } from "@/lib/services";

// Nepal is UTC+05:45 all year (no daylight saving), so the conversion is fixed.
function toUtcStamp(date: string, time: string, plusMinutes = 0) {
  const [h, m] = time.split(":").map(Number);
  let minutes = h * 60 + m + plusMinutes - (5 * 60 + 45);
  let day = date;
  while (minutes < 0) { minutes += 1440; day = addDays(day, -1); }
  while (minutes >= 1440) { minutes -= 1440; day = addDays(day, 1); }
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${day.replaceAll("-", "")}T${hh}${mm}00Z`;
}

function downloadCalendarFile(c: Confirmation) {
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//De Lavandis//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${c.reference}@delavandis`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${toUtcStamp(c.date, c.time)}`,
    `DTEND:${toUtcStamp(c.date, c.time, c.duration_min)}`,
    `SUMMARY:${c.service_name} at ${brand.name}`,
    `LOCATION:${brand.addressOneLine.replaceAll(",", "\\,")}`,
    `DESCRIPTION:Booking reference ${c.reference}\\nChange or cancel: ${manageUrl(c)}\\n${c.items
      .map((i) => `${formatTime(i.start)} ${i.service_name} with ${i.staff_name}`)
      .join("\\n")
      .replaceAll(",", "\\,")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `de-lavandis-${c.reference}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

/** The customer's private link to cancel or move this booking. */
export const manageUrl = (c: Confirmation) =>
  typeof window === "undefined" ? `/manage/${c.manage_token}` : `${window.location.origin}/manage/${c.manage_token}`;

function ManageLink({ c }: { c: Confirmation }) {
  const [copied, setCopied] = useState(false);
  const url = manageUrl(c);
  return (
    <section aria-label="Change or cancel" className="enter mt-10 max-w-3xl border-l-2 border-champagne bg-warm-white p-6" style={stagger(7)}>
      <h2 className="title">Need to change it?</h2>
      <p className="meta mt-1">
        Keep this private link. It lets you cancel or move this booking until a little before it starts. Anyone with the link can change your booking, so don&apos;t share it.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a href={url} className="link-line break-all text-sm" data-manage-link>{url}</a>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    </section>
  );
}

export function BookingConfirmation({ confirmation: c }: { confirmation: Confirmation }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <section className="container-x pt-16 pb-28 md:pt-24" aria-live="polite">
      {/* A champagne ring and tick draw themselves in, then the confirmation settles. */}
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="size-16 text-champagne">
        <circle cx="32" cy="32" r="30" stroke="currentColor" strokeWidth="1.25" pathLength={1} className="draw" style={{ "--length": 1 } as React.CSSProperties} />
        <path d="M20 33 L28.5 41 L45 24" stroke="#29221f" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" style={{ "--length": 1, "--delay": "0.55s" } as React.CSSProperties} />
      </svg>
      <p className="label-sm enter mt-8" style={stagger(2)}>Booking reference {c.reference}</p>
      <h1 ref={heading} tabIndex={-1} className="display-xl enter-headline mt-6 max-w-[12ch] outline-none" style={stagger(3)}>
        {c.replaces ? "Your booking has moved." : <>You&apos;re booked.</>}
      </h1>
      <p className="lede enter mt-8 max-w-[46ch]" style={stagger(5)}>
        {c.replaces ? (
          <>Your earlier booking, {c.replaces}, is cancelled. This is your new booking and reference.</>
        ) : (
          <>We look forward to seeing you. Please arrive a few minutes early, and quote your reference if you need to change anything.</>
        )}
      </p>

      {/* One piece: the hairline grid behind the cells must never show on its own. */}
      <dl className="enter mt-14 grid max-w-3xl gap-px border border-line bg-line sm:grid-cols-2" style={stagger(6)}>
        {[
          ["When", `${formatDateLong(c.date)} (${formatBs(c.date)}), ${formatTime(c.time)} – ${formatTime(c.end_time)}`],
          [c.items.length > 1 ? "Total length" : "Length", formatDuration(c.duration_min)],
          [c.items.length > 1 ? "Total price" : "Price", `${formatNpr(c.price_npr)}, paid at the salon`],
          ["Treatments", String(c.items.length)],
        ].map(([label, value]) => (
          <div key={label} className="bg-warm-white p-6">
            <dt className="meta">{label}</dt>
            <dd className="mt-1 text-lg">{value}</dd>
          </div>
        ))}
      </dl>

      {/* Each treatment, in order, with the specialist reserved for it. */}
      <section aria-label="Your treatments" className="enter mt-10 max-w-3xl" style={stagger(7)}>
        <h2 className="title">{c.items.length > 1 ? "Your treatments" : "Your treatment"}</h2>
        <ol className="mt-4 divide-y divide-line border-y border-line">
          {c.items.map((item) => (
            <li key={item.service_id} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline sm:gap-6">
              <span className="tabular-nums">{formatTime(item.start)} – {formatTime(item.end)}</span>
              <span>
                {item.service_name} <span className="meta">with {item.staff_name}</span>
              </span>
              <span className="meta tabular-nums">
                {formatDuration(item.duration_min)} · {formatNpr(item.price_npr)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {c.manage_token && <ManageLink c={c} />}

      <div className="enter mt-10 flex flex-wrap gap-4" style={stagger(8)}>
        <Button variant="outline" onClick={() => downloadCalendarFile(c)}>
          <CalendarPlus className="size-4" strokeWidth={1.5} aria-hidden="true" />
          Add to calendar
        </Button>
        <a href={brand.mapsUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
          Directions
        </a>
        <Link href="/" className={buttonVariants({ variant: "quiet" })}>
          Back to home
        </Link>
      </div>
    </section>
  );
}
