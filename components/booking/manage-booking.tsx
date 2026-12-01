"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { Confirmation } from "@/app/(site)/book/actions";
import { cancelManagedBooking, getMoveSlots, moveManagedBooking, type ManagedBooking } from "@/app/(site)/manage/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDateLong, formatTime, nowInNepal, STATUS_LABELS } from "@/lib/booking";
import { stagger } from "@/lib/motion";
import { formatBs } from "@/lib/nepali-date";
import type { Closure } from "@/lib/closures";
import { formatDuration, formatNpr } from "@/lib/services";
import { BookingConfirmation } from "./booking-confirmation";
import { DatePicker } from "./date-picker";
import { TimePicker } from "./time-picker";

type Slots =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; slots: string[] }
  | { state: "error"; message: string };

export function ManageBooking({
  token,
  booking: initial,
  windowDays,
  phone,
  closures = [],
}: {
  token: string;
  booking: ManagedBooking;
  windowDays: number;
  phone: string;
  closures?: Closure[];
}) {
  const [booking, setBooking] = useState(initial);
  const [moved, setMoved] = useState<Confirmation | null>(null);
  const [mode, setMode] = useState<"view" | "move" | "cancel">("view");
  const [today] = useState(() => nowInNepal().date);
  const [date, setDate] = useState(initial.date >= today ? initial.date : today);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<Slots>({ state: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const [, startLoading] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  const loadSlots = useCallback(() => {
    setSlots({ state: "loading" });
    startLoading(async () => {
      const result = await getMoveSlots(token, date);
      setSlots(result.ok ? { state: "ready", slots: result.value } : { state: "error", message: result.message });
      setTime("");
    });
  }, [token, date]);

  useEffect(() => {
    if (mode === "move") loadSlots();
  }, [mode, loadSlots]);

  if (moved) return <BookingConfirmation confirmation={moved} />;

  const when = `${formatDateLong(booking.date)} (${formatBs(booking.date)}), ${formatTime(booking.time)} – ${formatTime(booking.end_time)}`;
  const cancelled = booking.status === "cancelled";

  return (
    <section className="container-x pt-16 pb-28 md:pt-24">
      <p className="label-sm enter" style={stagger(1)}>Booking reference {booking.reference}</p>
      <h1 ref={heading} tabIndex={-1} className="display-xl enter-headline mt-6 max-w-[14ch] outline-none" style={stagger(2)}>
        {cancelled ? "This booking is cancelled." : "Your booking"}
      </h1>
      <p className="lede enter mt-8 max-w-[48ch]" style={stagger(4)}>
        {cancelled
          ? booking.cancelled_by === "customer"
            ? "You cancelled it, and the time is free for others. You're welcome to book again."
            : "The salon cancelled it. Please call us if you have any questions."
          : booking.status === "confirmed"
            ? `Hello ${booking.customer_name.split(" ")[0]}. Here are your details.`
            : `This booking is marked ${STATUS_LABELS[booking.status].toLowerCase()}.`}
      </p>

      <dl className="enter mt-12 grid max-w-3xl gap-px border border-line bg-line sm:grid-cols-2" style={stagger(5)}>
        {[
          ["When", when],
          [booking.items.length > 1 ? "Total length" : "Length", formatDuration(booking.duration_min)],
          [booking.items.length > 1 ? "Total price" : "Price", `${formatNpr(booking.price_npr)}, paid at the salon`],
          ["Status", STATUS_LABELS[booking.status]],
        ].map(([label, value]) => (
          <div key={label} className="bg-warm-white p-6">
            <dt className="meta">{label}</dt>
            <dd className="mt-1 text-lg">{value}</dd>
          </div>
        ))}
      </dl>

      <ol className="enter mt-8 max-w-3xl divide-y divide-line border-y border-line" style={stagger(6)}>
        {booking.items.map((item, i) => (
          <li key={i} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline sm:gap-6">
            <span className="tabular-nums">{formatTime(item.start)} – {formatTime(item.end)}</span>
            <span>{item.service_name} <span className="meta">with {item.staff_name}</span></span>
            <span className="meta tabular-nums">{formatDuration(item.duration_min)} · {formatNpr(item.price_npr)}</span>
          </li>
        ))}
      </ol>

      {error && <p role="alert" className="rise mt-8 max-w-3xl border-l-2 border-danger pl-4 text-danger">{error}</p>}

      {booking.can_change && mode === "view" && (
        <div className="enter mt-10 flex flex-wrap gap-4" style={stagger(7)}>
          <Button onClick={() => { setError(null); setMode("move"); }}>Change the time</Button>
          <Button variant="outline" onClick={() => { setError(null); setMode("cancel"); }}>Cancel booking</Button>
        </div>
      )}

      {!booking.can_change && booking.status === "confirmed" && (
        <p className="meta mt-10 max-w-[52ch]">
          It&apos;s now within {booking.cutoff_hours} {booking.cutoff_hours === 1 ? "hour" : "hours"} of your appointment, so it can&apos;t be changed online. Please call us on {phone}.
        </p>
      )}

      {mode === "cancel" && (
        <div className="rise mt-10 max-w-xl border-l-2 border-danger/60 bg-warm-white p-6">
          <p className="text-lg">Cancel this booking{booking.items.length > 1 ? ` and all ${booking.items.length} treatments` : ""}?</p>
          <p className="meta mt-1">Your time is released to other customers straight away. This can&apos;t be undone online.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={busy}
              className="bg-danger hover:bg-danger/90"
              onClick={() =>
                startBusy(async () => {
                  const result = await cancelManagedBooking(token);
                  if (result.ok) {
                    setBooking(result.value);
                    setMode("view");
                    heading.current?.focus();
                  } else setError(result.message);
                })
              }
            >
              {busy ? "Cancelling…" : "Yes, cancel it"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setMode("view")}>Keep my booking</Button>
          </div>
        </div>
      )}

      {mode === "move" && (
        <div className="rise mt-10 max-w-3xl">
          <h2 className="display-md">Choose a new time</h2>
          <p className="meta mt-2">Same treatments, in the same order. Your current booking stays until the new one is confirmed.</p>
          <div className="mt-8">
            <DatePicker today={today} days={windowDays} value={date} closures={closures} onChange={(d) => { setDate(d); setError(null); }} />
          </div>
          <div className="mt-8">
            <TimePicker hasService slots={slots} value={time} onChange={setTime} onRetry={loadSlots} />
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button
              disabled={!time || busy}
              onClick={() =>
                startBusy(async () => {
                  const result = await moveManagedBooking(token, date, time);
                  if (result.ok) {
                    setMoved(result.value);
                    window.scrollTo({ top: 0 });
                  } else {
                    setError(result.message);
                    if (result.code === "slot_unavailable") loadSlots();
                  }
                })
              }
            >
              {busy ? "Moving…" : time ? `Move to ${formatTime(time)}` : "Choose a time"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setMode("view")}>Keep the current time</Button>
          </div>
        </div>
      )}

      {cancelled && (
        <Link href="/book" className={`${buttonVariants({ variant: "outline" })} mt-10`}>Book again</Link>
      )}
    </section>
  );
}
