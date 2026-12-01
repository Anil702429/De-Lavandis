import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { ManageBooking } from "@/components/booking/manage-booking";
import { getClosures, getSettings } from "@/lib/public-data";
import { loadManagedBooking } from "../actions";

export const metadata: Metadata = {
  title: "Your booking",
  // The address is a private key: keep it out of search engines and other sites' logs.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [booking, settings, closures] = await Promise.all([loadManagedBooking(token), getSettings(), getClosures()]);

  if (!booking) {
    return (
      <section className="container-x pt-16 pb-28 md:pt-24">
        <h1 className="display-xl enter-headline max-w-[14ch]">We couldn&apos;t find that booking.</h1>
        <p className="lede enter mt-8 max-w-[46ch]">
          Check that you opened the whole link from your confirmation. If it still doesn&apos;t work, please
          call us on {settings.phone} and we&apos;ll help.
        </p>
        <Link href="/" className={`${buttonVariants({ variant: "outline" })} mt-10`}>Back to home</Link>
      </section>
    );
  }

  return <ManageBooking token={token} booking={booking} windowDays={settings.booking_window_days} phone={settings.phone} closures={closures} />;
}
