"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  bookAppointment,
  getAvailableSlots,
  type Confirmation,
} from "@/app/(site)/book/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, bookingRequestSchema, MAX_SERVICES, nowInNepal, type BookingRequest } from "@/lib/booking";
import { closureOn, type Closure } from "@/lib/closures";
import type { Service } from "@/lib/services";
import { stagger } from "@/lib/motion";
import { BookingConfirmation } from "./booking-confirmation";
import { BookingSummary } from "./booking-summary";
import { DatePicker } from "./date-picker";
import { ServicePicker } from "./service-picker";
import { Step } from "./step";
import { TimePicker } from "./time-picker";

type Slots =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; slots: string[] }
  | { state: "error"; message: string };

export function BookingFlow({
  services,
  initialServiceId,
  windowDays,
  closures = [],
}: {
  services: Service[];
  initialServiceId: string | null;
  windowDays: number;
  closures?: Closure[];
}) {
  const [today] = useState(() => nowInNepal().date);
  // Start on the first day the salon is open.
  const [firstOpen] = useState(() => {
    let d = today;
    for (let i = 0; i < windowDays && closureOn(d, closures); i++) d = addDays(d, 1);
    return d;
  });
  const [slots, setSlots] = useState<Slots>({ state: "idle" });
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [, startLoading] = useTransition();

  const {
    control,
    register,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<BookingRequest>({
    resolver: zodResolver(bookingRequestSchema),
    defaultValues: {
      service_ids: initialServiceId ? [initialServiceId] : [],
      date: firstOpen,
      time: "",
      customer_name: "",
      customer_phone: "",
      consent: false,
    },
  });
  const [serviceIds, date, time] = useWatch({ control, name: ["service_ids", "date", "time"] });
  // Chosen services in the order they'll be performed.
  const chosen = serviceIds
    .map((id) => services.find((s) => s.id === id))
    .filter((s): s is Service => !!s);
  // A stable key, so availability refetches only when the list or its order changes.
  const sequenceKey = serviceIds.join(",");

  const setServices = (next: string[]) => {
    setNotice(null);
    setValue("service_ids", next, { shouldValidate: true });
  };
  const toggleService = (id: string) =>
    setServices(serviceIds.includes(id) ? serviceIds.filter((x) => x !== id) : [...serviceIds, id]);

  const loadSlots = useCallback(
    (keepTime: boolean) => {
      const ids = sequenceKey ? sequenceKey.split(",") : [];
      if (ids.length === 0 || !date) return;
      setSlots({ state: "loading" });
      startLoading(async () => {
        try {
          const result = await getAvailableSlots(ids, date);
          if (!result.ok) {
            setSlots({ state: "error", message: result.message });
            return;
          }
          setSlots({ state: "ready", slots: result.slots });
          if (!keepTime || !result.slots.includes(time)) setValue("time", "");
        } catch {
          setSlots({ state: "error", message: "Availability couldn't load. Check your connection." });
        }
      });
    },
    // `time` is read for the keep-time check only; changing it must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sequenceKey, date, setValue],
  );

  // Fetch whenever the services, their order or the date change.
  useEffect(() => loadSlots(false), [loadSlots]);

  // Refresh when the visitor comes back to the tab, so the times shown stay current.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && loadSlots(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadSlots]);

  async function onSubmit(values: BookingRequest) {
    setNotice(null);
    try {
      const result = await bookAppointment(values);
      if (result.ok) {
        setConfirmation(result.confirmation);
        window.scrollTo({ top: 0 });
        return;
      }
      setNotice(result.message);
      if (result.code === "slot_unavailable") {
        setValue("time", "");
        loadSlots(false);
        document.getElementById("step-time")?.scrollIntoView({ block: "start" });
      }
    } catch {
      setNotice("The booking couldn't be sent. Check your connection and try again.");
    }
  }

  if (confirmation) return <BookingConfirmation confirmation={confirmation} />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="container-x pt-12 pb-24 md:pt-20 md:pb-32">
      <h1 className="display-xl enter-headline max-w-[12ch]" style={stagger(0)}>Book an appointment</h1>
      <p className="lede enter mt-6 max-w-[48ch]" style={stagger(2)}>
        Choose one or more treatments and a time. Your appointment is confirmed straight
        away, and a specialist is reserved for each treatment.
      </p>

      <div className="mt-14 grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="min-w-0 space-y-14 lg:col-span-8">
          <Step number={1} title="Treatments" error={errors.service_ids?.message ?? errors.service_ids?.root?.message}>
            <ServicePicker services={services} value={serviceIds} max={MAX_SERVICES} onToggle={toggleService} />
          </Step>

          <Step number={2} title="Date and time" id="step-time" error={errors.date?.message ?? errors.time?.message}>
            <DatePicker
              today={today}
              days={windowDays}
              value={date}
              closures={closures}
              onChange={(d) => {
                setNotice(null);
                setValue("date", d, { shouldValidate: true });
              }}
            />
            <div className="mt-8">
              <TimePicker
                hasService={chosen.length > 0}
                slots={slots}
                value={time}
                onChange={(t) => setValue("time", t, { shouldValidate: true })}
                onRetry={() => loadSlots(true)}
              />
            </div>
          </Step>

          {/* Honeypot: invisible to people, screen readers and the keyboard; bots fill it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="website">Website</label>
            <input id="website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
          </div>

          <Step number={3} title="Your details">
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <Label htmlFor="customer_name">Full name</Label>
                <Input
                  id="customer_name"
                  autoComplete="name"
                  aria-invalid={!!errors.customer_name}
                  aria-describedby="customer_name-error"
                  {...register("customer_name")}
                />
                <FieldError id="customer_name-error" message={errors.customer_name?.message} />
              </div>
              <div>
                <Label htmlFor="customer_phone">Mobile number</Label>
                <Input
                  id="customer_phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="98XXXXXXXX"
                  aria-invalid={!!errors.customer_phone}
                  aria-describedby="customer_phone-error"
                  {...register("customer_phone")}
                />
                <FieldError id="customer_phone-error" message={errors.customer_phone?.message} />
              </div>
            </div>
            <p className="meta mt-4">We only use your number about this appointment.</p>
            <div className="mt-6">
              <label htmlFor="consent" className="flex min-h-11 items-start gap-3">
                <input
                  id="consent"
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-espresso"
                  aria-invalid={!!errors.consent}
                  aria-describedby="consent-error"
                  {...register("consent")}
                />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" target="_blank" className="link-line font-normal">booking terms</Link>{" "}
                  and have read the{" "}
                  <Link href="/privacy" target="_blank" className="link-line font-normal">privacy policy</Link>.
                </span>
              </label>
              <FieldError id="consent-error" message={errors.consent?.message} />
            </div>
          </Step>
        </div>

        <aside className="enter lg:col-span-4" style={stagger(4)}>
          <div className="lg:sticky lg:top-28">
            <BookingSummary
              services={chosen}
              date={date}
              time={time}
              onRemove={(id) => setServices(serviceIds.filter((x) => x !== id))}
            />
            {notice && (
              <p role="alert" className="rise mt-6 border-l-2 border-danger pl-4 text-danger">
                {notice}
              </p>
            )}
            <Button type="submit" size="lg" disabled={isSubmitting} className="mt-6 w-full">
              {isSubmitting ? "Confirming…" : "Confirm booking"}
            </Button>
            <p className="meta mt-4 text-center">No payment now. Pay at the salon.</p>
          </div>
        </aside>
      </div>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} className="mt-2 text-sm text-danger empty:hidden">
      {message}
    </p>
  );
}
