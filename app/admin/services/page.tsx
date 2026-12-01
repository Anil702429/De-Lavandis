import { getCurrentAdmin } from "@/lib/admin-auth";
import { ServiceEditor } from "@/components/admin/service-editor";
import { AdminPageHeader, LoadError, OwnerOnly } from "@/components/admin/ui";
import { getAdminServices, getAdminStaff } from "@/lib/admin-data";

export const metadata = { title: "Services" };

export default async function ServicesAdminPage() {
  const user = await getCurrentAdmin();
  if (user?.role !== "owner") {
    return (
      <>
        <AdminPageHeader title="Services" />
        <OwnerOnly what="services" />
      </>
    );
  }
  const [services, staff] = await Promise.all([getAdminServices(), getAdminStaff()]);

  return (
    <>
      <AdminPageHeader
        title="Services"
        description="What customers can book online, with prices and lengths. Hidden services stay in your records but can't be booked."
      />
      {services && staff ? (
        <ServiceEditor
          services={services}
          // Who can actually take each service: active staff with it assigned and some working hours.
          performers={Object.fromEntries(
            services.map((s) => [
              s.id,
              staff.filter((p) => p.active && p.staff_hours.length > 0 && p.staff_services.some((x) => x.service_id === s.id)).length,
            ]),
          )}
        />
      ) : (
        <LoadError />
      )}
    </>
  );
}
