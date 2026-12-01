"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { Confirmation } from "@/app/(site)/book/actions";
import { createSalonBooking, getSalonSlots } from "@/app/admin/_actions/appointments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminService } from "@/lib/admin-data";
import { customerSchema, formatDateLong, formatTime, MAX_SERVICES, nowInNepal } from "@/lib/booking";
import { formatDuration, formatNpr } from "@/lib/services";
import { cn } from "@/lib/utils";
import { SalonTimePicker, type SalonSlots } from "./salon-time-picker";
import { FieldError, InlineError } from "./ui";

type Source = "walk_in" | "phone";

/** A walk-in or phone booking, made by the salon. Specialists are assigned automatically. */
export function SalonBookingForm({ services }: { services: AdminService[] }) {
  const [today] = useState(() => nowInNepal().date);
  const [chosen, setChosen] = useState<string[]>([]);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<SalonSlots>({ state: "idle" });
  const [source, setSource] = useState<Source>("walk_in");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmation | null>(null);
  const [pending, startSaving] = useTransition();
  const [, startLoading] = useTransition();
  const key = chosen.join(",");

  useEffect(() => {
    setTime("");
    if (!key || !date) {
      setSlots({ state: "idle" });
      return;
    }
    setSlots({ state: "loading" });
    let current = true;
    startLoading(async () => {
      const result = await getSalonSlots(key.split(","), date).catch(() => ({ ok: false as const, message: "Times couldn't load. Try again." }));
      if (current) setSlots(result.ok ? { state: "ready", slots: result.slots } : { state: "error", message: result.message });
    });
    return () => { current = false; };
  }, [key, date]);

  const picked = chosen.map((id) => services.find((s) => s.id === id)!).filter(Boolean);
  const customer = customerSchema.safeParse({ customer_name: name, customer_phone: phone });
  const fieldError = (field: "customer_name" | "customer_phone") =>
    tried && !customer.success ? customer.error.issues.find((i) => i.path[0] === field)?.message : undefined;

  if (done) {
    const link = `${window.location.origin}/manage/${done.manage_token}`;
    return (
      <section aria-live="polite" className="rise bg-warm-white p-6" data-salon-confirmation>
        <p className="label-sm">Booked · {done.reference}</p>
        <p className="mt-3 text-lg">
          {formatDateLong(done.date)}, {formatTime(done.time)} – {formatTime(done.end_time)}
        </p>
        <ol className="mt-4 space-y-1">
          {done.items.map((i) => (
            <li key={i.service_id}>
              <span className="tabular-nums">{formatTime(i.start)}</span> {i.service_name} <span className="meta">with {i.staff_name}</span>
            </li>
          ))}
        </ol>
        <p className="meta mt-4 text-sm">{formatNpr(done.price_npr)} · {formatDuration(done.duration_min)}</p>
        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm">The customer&apos;s private link to change or cancel it. Send it to them yourself, for example on WhatsApp:</p>
          <p className="mt-2 flex flex-wrap items-center gap-3">
            <span className="break-all text-sm" data-manage-link>{link}</span>
            <CopyButton text={link} />
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => { setDone(null); setChosen([]); setName(""); setPhone(""); setTried(false); }}>Make another booking</Button>
          <Link href="/admin/bookings" className="inline-flex h-11 items-center px-3 text-sm link-line">Back to bookings</Link>
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      className="space-y-10"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        setError(null);
        if (!chosen.length || !time || !customer.success) return;
        startSaving(async () => {
          try {
            const result = await createSalonBooking({ service_ids: chosen, date, time, customer_name: name, customer_phone: phone, source });
            if (result.ok) setDone(result.confirmation);
            else {
              setError(result.message);
              const again = await getSalonSlots(chosen, date);
              if (again.ok) { setSlots({ state: "ready", slots: again.slots }); setTime(""); }
            }
          } catch {
            setError("That didn't reach the server. Check your connection and try again.");
          }
        });
      }}
    >
      <fieldset>
        <legend className="title">Treatments</legend>
        <p className="meta mt-1 text-sm">Done one after another, in the order you tick them. Up to {MAX_SERVICES}.</p>
        <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
          {services.map((s) => {
            const at = chosen.indexOf(s.id);
            const full = at === -1 && chosen.length >= MAX_SERVICES;
            return (
              <li key={s.id}>
                <label className={cn("flex min-h-11 items-center gap-3 border border-line bg-warm-white px-3 py-2", at !== -1 && "border-espresso", full && "opacity-50")}>
                  <input
                    type="checkbox"
                    className="size-4 accent-espresso"
                    checked={at !== -1}
                    disabled={full}
                    onChange={() => setChosen(at === -1 ? [...chosen, s.id] : chosen.filter((x) => x !== s.id))}
                  />
                  <span className="flex-1">
                    {s.name}
                    {!s.active && <span className="meta text-xs"> · hidden online</span>}
                    <span className="meta block text-xs">{formatNpr(s.price_npr)} · {formatDuration(s.duration_min)}</span>
                  </span>
                  {at !== -1 && <span className="figure text-lg" aria-label={`number ${at + 1} in order`}>{at + 1}</span>}
                </label>
              </li>
            );
          })}
        </ul>
        {tried && !chosen.length && <FieldError id="services-error" message="Choose at least one treatment." />}
        {picked.length > 0 && (
          <p className="meta mt-3 text-sm">
            {picked.map((s) => s.name).join(" → ")} · {formatNpr(picked.reduce((n, s) => n + s.price_npr, 0))} ·{" "}
            {formatDuration(picked.reduce((n, s) => n + s.duration_min, 0))}
          </p>
        )}
      </fieldset>

      <div>
        <h2 className="title">When</h2>
        <div className="mt-4 max-w-xs">
          <Label htmlFor="salon-date">Date</Label>
          <Input id="salon-date" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="mt-5">
          <SalonTimePicker
            slots={slots}
            value={time}
            onChange={setTime}
            idleText="Choose treatments to see free times."
            emptyText="No free times that day for these treatments. The salon may be closed, or everyone is booked."
          />
          {tried && chosen.length > 0 && !time && <FieldError id="time-error" message="Choose a time." />}
        </div>
        {date === today && <p className="meta mt-3 text-xs">Earlier times today are shown too, for walk-ins who have already started.</p>}
      </div>

      <fieldset>
        <legend className="title">Customer</legend>
        <div className="mt-4 flex flex-wrap gap-5" role="radiogroup" aria-label="How they booked">
          {([["walk_in", "Walk-in"], ["phone", "By phone"]] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="source" className="size-4 accent-espresso" checked={source === value} onChange={() => setSource(value)} />
              {label}
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="salon-name">Full name</Label>
            <Input id="salon-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
              aria-invalid={fieldError("customer_name") ? true : undefined} aria-describedby="salon-name-error" />
            <FieldError id="salon-name-error" message={fieldError("customer_name")} />
          </div>
          <div>
            <Label htmlFor="salon-phone">Mobile number</Label>
            <Input id="salon-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off"
              placeholder="98XXXXXXXX" aria-invalid={fieldError("customer_phone") ? true : undefined} aria-describedby="salon-phone-error" />
            <FieldError id="salon-phone-error" message={fieldError("customer_phone")} />
          </div>
        </div>
      </fieldset>

      <div>
        <InlineError message={error} />
        <Button type="submit" size="lg" disabled={pending} className="mt-2">
          {pending ? "Booking…" : time ? `Book for ${formatTime(time)}` : "Book"}
        </Button>
      </div>
    </form>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}
