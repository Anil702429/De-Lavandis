import { StaffEditor } from "@/components/admin/staff-editor";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAdminServices, getAdminSettings, getAdminStaff } from "@/lib/admin-data";

export const metadata = { title: "Staff" };

export default async function StaffAdminPage() {
  const [staff, services, settings] = await Promise.all([getAdminStaff(), getAdminServices(), getAdminSettings()]);

  return (
    <>
      <AdminPageHeader
        title="Staff"
        description="Who can perform each service, and when they work. Online bookings are assigned automatically to someone free and qualified."
      />
      {staff && services && settings ? (
        <StaffEditor staff={staff} services={services} openTime={settings.open_time} closeTime={settings.close_time} />
      ) : (
        <LoadError />
      )}
    </>
  );
}
