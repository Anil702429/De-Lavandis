import type { Metadata } from "next";
import { BookingFlow } from "@/components/booking/booking-flow";
import { getClosures, getServices, getSettings } from "@/lib/public-data";
import { telHref } from "@/lib/phone";
import { getPublicDb } from "@/lib/db";

export const metadata: Metadata = {
  title: "Book an appointment",
  description: "Choose a treatment, see live availability and confirm your appointment instantly.",
};

// Availability must always be current, so this page is never cached.
export const dynamic = "force-dynamic";

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string | string[] }>;
}) {
  const [{ service }, services, settings, closures] = await Promise.all([
    searchParams,
    getServices(),
    getSettings(),
    getClosures(),
  ]);

  const unavailable = !getPublicDb()
    ? "Online booking isn't connected yet."
    : !settings.accepting_bookings
      ? "We aren't taking online bookings right now."
      : services.length === 0
        ? "No services are open for online booking right now."
        : null;

  if (unavailable) {
    return (
      <section className="container-x pt-16 pb-28 md:pt-24">
        <h1 className="display-xl max-w-[12ch]">Book an appointment</h1>
        <p className="lede mt-8 max-w-[46ch]">
          {unavailable} Please call{" "}
          <a href={telHref(settings.phone)} className="text-espresso underline underline-offset-4">
            {settings.phone}
          </a>{" "}
          and we&apos;ll arrange a time with you.
        </p>
      </section>
    );
  }

  const preselected = services.some((s) => s.id === service) ? (service as string) : null;

  return (
    <BookingFlow
      services={services}
      initialServiceId={preselected}
      windowDays={Math.min(settings.booking_window_days, 28)}
      closures={closures}
    />
  );
}
