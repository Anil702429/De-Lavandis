"use client";

import { useEffect, useState, useTransition } from "react";
import { getSalonSlots, moveAppointment } from "@/app/admin/_actions/appointments";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateLong, formatTime, nowInNepal } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { SalonTimePicker, type SalonSlots } from "./salon-time-picker";

/**
 * Moves a booking in place: same reference, customer link and prices. The times offered
 * count the booking's own current slot as free.
 */
export function MoveBooking({
  id,
  date: currentDate,
  onClose,
  onMoved,
}: {
  id: string;
  date: string;
  onClose: () => void;
  onMoved: (message: string) => void;
}) {
  const [today] = useState(() => nowInNepal().date);
  const [date, setDate] = useState(currentDate >= today ? currentDate : today);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<SalonSlots>({ state: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startMoving] = useTransition();
  const [, startLoading] = useTransition();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setTime("");
    if (!date) return;
    setSlots({ state: "loading" });
    let current = true;
    startLoading(async () => {
      const result = await getSalonSlots([], date, id).catch(() => ({ ok: false as const, message: "Times couldn't load. Try again." }));
      if (current) setSlots(result.ok ? { state: "ready", slots: result.slots } : { state: "error", message: result.message });
    });
    return () => {
      current = false;
    };
  }, [id, date, reload]);

  const button = "h-9 rounded-[2px] border px-3 text-sm transition-colors duration-200 disabled:opacity-50";

  return (
    <div className="rise max-w-md border-l-2 border-champagne pl-3" data-move-panel onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <p className="text-sm">Move to another time. The reference, the customer&apos;s link and the price stay the same.</p>
      <div className="mt-3 max-w-[12rem]">
        <Label htmlFor={`move-${id}-date`}>Date</Label>
        <Input id={`move-${id}-date`} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-10" />
      </div>
      <div className="mt-3">
        <SalonTimePicker
          slots={slots}
          value={time}
          onChange={setTime}
          label="New time"
          idleText="Choose a date."
          emptyText="No free times that day. The salon may be closed, or everyone is booked."
        />
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={!time || pending}
          onClick={() =>
            startMoving(async () => {
              setError(null);
              try {
                const result = await moveAppointment(id, date, time);
                if (result.ok) onMoved(`Moved to ${formatTime(time)}${date !== currentDate ? `, ${formatDateLong(date)}` : ""}`);
                else {
                  setError(result.message);
                  setReload((n) => n + 1);
                }
              } catch {
                setError("That didn't reach the server. Check your connection and try again.");
              }
            })
          }
          className={cn(button, "border-espresso bg-espresso text-warm-white hover:bg-espresso/90")}
        >
          {pending ? "Moving…" : time ? `Move to ${formatTime(time)}` : "Choose a time"}
        </button>
        <button type="button" onClick={onClose} className={cn(button, "border-espresso/30 hover:border-espresso")}>
          Keep the time
        </button>
      </div>
    </div>
  );
}
