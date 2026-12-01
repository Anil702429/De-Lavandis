import { getCurrentAdmin } from "@/lib/admin-auth";
import { StaffEditor } from "@/components/admin/staff-editor";
import { AdminPageHeader, LoadError, OwnerOnly } from "@/components/admin/ui";
import { getAdminServices, getAdminSettings, getAdminStaff } from "@/lib/admin-data";

export const metadata = { title: "Staff" };

export default async function StaffAdminPage() {
  const user = await getCurrentAdmin();
  if (user?.role !== "owner") {
    return (
      <>
        <AdminPageHeader title="Staff" />
        <OwnerOnly what="staff and their hours" />
      </>
    );
  }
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
