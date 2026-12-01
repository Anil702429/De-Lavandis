"use client";

import { useState } from "react";
import { setAcceptingBookings, updateSettings } from "@/app/admin/_actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PHONE_PATTERN } from "@/lib/booking";
import type { SalonSettings } from "@/lib/settings";
import { FieldError, InlineError, SaveStatus, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

export function SettingsForm({ settings }: { settings: SalonSettings }) {
  const stored = {
    salon_name: settings.salon_name,
    tagline: settings.tagline,
    phone: settings.phone,
    open_time: settings.open_time,
    close_time: settings.close_time,
    slot_interval_min: String(settings.slot_interval_min),
    booking_window_days: String(settings.booking_window_days),
    max_upcoming_per_phone: String(settings.max_upcoming_per_phone),
    change_cutoff_hours: String(settings.change_cutoff_hours),
  };
  const [values, setValues] = useState(stored);
  const [saved, setSaved] = useState(false);
  const [tried, setTried] = useState(false);
  const dirty = (Object.keys(stored) as (keyof typeof stored)[]).some((k) => stored[k] !== values[k]);

  // The same rules the server applies, shown beside the field they concern.
  const problems: Partial<Record<keyof typeof stored, string>> = {};
  if (values.salon_name.trim().length < 2) problems.salon_name = "Enter the salon name.";
  if (values.tagline.trim().length < 2) problems.tagline = "Enter a tagline.";
  if (!PHONE_PATTERN.test(values.phone.trim())) problems.phone = "Enter a phone number, such as 981-8571406.";
  if (values.close_time <= values.open_time) problems.close_time = "Closing time must be after opening time.";
  const days = Number(values.booking_window_days);
  if (!Number.isInteger(days) || days < 1 || days > 90) problems.booking_window_days = "Choose between 1 and 90 days.";
  const perPhone = Number(values.max_upcoming_per_phone);
  if (!Number.isInteger(perPhone) || perPhone < 1 || perPhone > 20) problems.max_upcoming_per_phone = "Choose between 1 and 20.";
  const cutoff = Number(values.change_cutoff_hours);
  if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 72) problems.change_cutoff_hours = "Choose between 0 and 72 hours.";
  const errors = tried ? problems : {};
  const invalid = (key: keyof typeof stored) =>
    errors[key] ? { "aria-invalid": true as const, "aria-describedby": `${key}-error` } : {};
  const save = useAdminAction();
  const toggle = useAdminAction();

  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setSaved(false);
    setValues({ ...values, [key]: e.target.value });
  };

  return (
    <div className="max-w-3xl space-y-12">
      <section className="flex flex-wrap items-center justify-between gap-6 bg-warm-white p-6">
        <div>
          <h2 className="title">Online booking</h2>
          <p className="meta mt-1">
            {settings.accepting_bookings
              ? "Open. Customers can book any free time."
              : "Paused. The booking page asks customers to call instead."}
          </p>
        </div>
        <Switch
          checked={settings.accepting_bookings}
          disabled={toggle.pending}
          label="Accepting online bookings"
          onChange={(next) => toggle.run(() => setAcceptingBookings(next))}
        />
        <p role="status" aria-live="polite" className="w-full text-sm empty:hidden">
          {toggle.saved && (
            <span className="pop text-success">
              {settings.accepting_bookings ? "Online booking is open again." : "Online booking is paused."}
            </span>
          )}
        </p>
        <InlineError message={toggle.error} />
      </section>

      <form
        noValidate
        className="space-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          setTried(true);
          if (Object.keys(problems).length) return;
          save.run(
            () =>
              updateSettings({
                ...values,
                slot_interval_min: Number(values.slot_interval_min) as 15 | 30 | 60,
                booking_window_days: Number(values.booking_window_days),
                max_upcoming_per_phone: Number(values.max_upcoming_per_phone),
                change_cutoff_hours: Number(values.change_cutoff_hours),
              }),
            () => { setSaved(true); setTried(false); },
          );
        }}
      >
        <fieldset>
          <legend className="title mb-6">Salon details</legend>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <Label htmlFor="salon_name">Salon name</Label>
              <Input id="salon_name" value={values.salon_name} onChange={set("salon_name")} maxLength={60} required {...invalid("salon_name")} />
              <FieldError id="salon_name-error" message={errors.salon_name} />
            </div>
            <div>
              <Label htmlFor="phone">Phone and WhatsApp number</Label>
              <Input id="phone" type="tel" value={values.phone} onChange={set("phone")} required {...invalid("phone")} />
              <FieldError id="phone-error" message={errors.phone} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="tagline">Tagline</Label>
              <Input id="tagline" value={values.tagline} onChange={set("tagline")} maxLength={80} required {...invalid("tagline")} />
              <FieldError id="tagline-error" message={errors.tagline} />
              <p className="meta mt-2 text-sm">The large headline on the home page.</p>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="title mb-6">Opening hours and booking rules</legend>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <Label htmlFor="open_time">Opens</Label>
              <Input id="open_time" type="time" step={900} value={values.open_time} onChange={set("open_time")} required />
            </div>
            <div>
              <Label htmlFor="close_time">Closes</Label>
              <Input id="close_time" type="time" step={900} value={values.close_time} onChange={set("close_time")} required {...invalid("close_time")} />
              <FieldError id="close_time-error" message={errors.close_time} />
            </div>
            <div>
              <Label htmlFor="slot_interval_min">Appointment start times</Label>
              <NativeSelect id="slot_interval_min" value={values.slot_interval_min} onChange={set("slot_interval_min")}>
                <NativeSelectOption value="15">Every 15 minutes</NativeSelectOption>
                <NativeSelectOption value="30">Every 30 minutes</NativeSelectOption>
                <NativeSelectOption value="60">Every hour</NativeSelectOption>
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="booking_window_days">How far ahead customers can book (days)</Label>
              <Input id="booking_window_days" type="number" inputMode="numeric" min={1} max={90} value={values.booking_window_days} onChange={set("booking_window_days")} required {...invalid("booking_window_days")} />
              <FieldError id="booking_window_days-error" message={errors.booking_window_days} />
            </div>
            <div>
              <Label htmlFor="max_upcoming_per_phone">Upcoming bookings allowed per phone number</Label>
              <Input id="max_upcoming_per_phone" type="number" inputMode="numeric" min={1} max={20} value={values.max_upcoming_per_phone} onChange={set("max_upcoming_per_phone")} required {...invalid("max_upcoming_per_phone")} />
              <FieldError id="max_upcoming_per_phone-error" message={errors.max_upcoming_per_phone} />
              <p className="meta mt-2 text-sm">Stops one person, or a bot, filling the calendar. Beyond this, customers are asked to call.</p>
            </div>
            <div>
              <Label htmlFor="change_cutoff_hours">Customers can cancel or move a booking until (hours before)</Label>
              <Input id="change_cutoff_hours" type="number" inputMode="numeric" min={0} max={72} value={values.change_cutoff_hours} onChange={set("change_cutoff_hours")} required {...invalid("change_cutoff_hours")} />
              <FieldError id="change_cutoff_hours-error" message={errors.change_cutoff_hours} />
              <p className="meta mt-2 text-sm">After this, the link in their confirmation asks them to call instead.</p>
            </div>
          </div>
          <p className="meta mt-4 text-sm">
            Bookable times also depend on each person&apos;s hours on the Staff page.
          </p>
        </fieldset>

        <div className="flex items-center gap-5">
          <Button type="submit" disabled={save.pending}>{save.pending ? "Saving…" : "Save settings"}</Button>
          <SaveStatus saved={saved && !dirty} dirty={dirty} savedText="Saved. The site is updated." />
        </div>
        <InlineError message={save.error} />
      </form>
    </div>
  );
}
