import { SettingsForm } from "@/components/admin/settings-form";
import { AdminPageHeader, LoadError } from "@/components/admin/ui";
import { getAdminSettings } from "@/lib/admin-data";

export const metadata = { title: "Settings" };

export default async function SettingsAdminPage() {
  const settings = await getAdminSettings();

  return (
    <>
      <AdminPageHeader title="Settings" description="Salon details shown across the site, and the rules online booking follows." />
      {settings ? <SettingsForm settings={settings} /> : <LoadError />}
    </>
  );
}
