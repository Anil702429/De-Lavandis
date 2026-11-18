import { ServiceEditor } from "@/components/admin/service-editor";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAdminServices } from "@/lib/admin-data";

export const metadata = { title: "Services" };

export default async function ServicesAdminPage() {
  const services = await getAdminServices();

  return (
    <>
      <AdminPageHeader
        title="Services"
        description="What customers can book online, with prices and lengths. Hidden services stay in your records but can't be booked."
      />
      {services ? <ServiceEditor services={services} /> : <LoadError />}
    </>
  );
}
