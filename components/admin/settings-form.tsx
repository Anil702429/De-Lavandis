"use client";

import { useState } from "react";
import { setAcceptingBookings, updateSettings } from "@/app/admin/_actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { SalonSettings } from "@/lib/settings";
import { InlineError, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

export function SettingsForm({ settings }: { settings: SalonSettings }) {
  const [values, setValues] = useState({
    salon_name: settings.salon_name,
    tagline: settings.tagline,
    phone: settings.phone,
    open_time: settings.open_time,
    close_time: settings.close_time,
    slot_interval_min: String(settings.slot_interval_min),
    booking_window_days: String(settings.booking_window_days),
  });
  const [saved, setSaved] = useState(false);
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
        <InlineError message={toggle.error} />
      </section>

      <form
        className="space-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          save.run(
            () =>
              updateSettings({
                ...values,
                slot_interval_min: Number(values.slot_interval_min) as 15 | 30 | 60,
                booking_window_days: Number(values.booking_window_days),
              }),
            () => setSaved(true),
          );
        }}
      >
        <fieldset>
          <legend className="title mb-6">Salon details</legend>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <Label htmlFor="salon_name">Salon name</Label>
              <Input id="salon_name" value={values.salon_name} onChange={set("salon_name")} required />
            </div>
            <div>
              <Label htmlFor="phone">Phone and WhatsApp number</Label>
              <Input id="phone" type="tel" value={values.phone} onChange={set("phone")} required />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="tagline">Tagline</Label>
              <Input id="tagline" value={values.tagline} onChange={set("tagline")} required />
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
              <Input id="close_time" type="time" step={900} value={values.close_time} onChange={set("close_time")} required />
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
              <Input id="booking_window_days" type="number" min={1} max={90} value={values.booking_window_days} onChange={set("booking_window_days")} required />
            </div>
          </div>
          <p className="meta mt-4 text-sm">
            Bookable times also depend on each person&apos;s hours on the Staff page.
          </p>
        </fieldset>

        <div className="flex items-center gap-5">
          <Button type="submit" disabled={save.pending}>{save.pending ? "Saving…" : "Save settings"}</Button>
          {saved && <span role="status" className="text-sm text-success">Saved. The site is updated.</span>}
        </div>
        <InlineError message={save.error} />
      </form>
    </div>
  );
}
