import Link from "next/link";
import { SalonBookingForm } from "@/components/admin/salon-booking-form";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAdminServices } from "@/lib/admin-data";

export const metadata = { title: "New booking" };

export default async function NewBookingPage() {
  const services = await getAdminServices();
  return (
    <>
      <AdminPageHeader
        title="New booking"
        description="For walk-ins and phone calls. Specialists are assigned automatically, and every booking rule applies except the online-only ones: you can book while online booking is paused, further ahead, and earlier today."
      >
        <Link href="/admin/bookings" className="link-line text-sm">All bookings</Link>
      </AdminPageHeader>
      {services ? <SalonBookingForm services={services} /> : <LoadError />}
    </>
  );
}
