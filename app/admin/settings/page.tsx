import Link from "next/link";
import { getCurrentAdmin } from "@/lib/admin-auth";
import { ClosuresEditor } from "@/components/admin/closures-editor";
import { MessagesPanel } from "@/components/admin/messages-panel";
import { SettingsForm } from "@/components/admin/settings-form";
import { AdminPageHeader, LoadError, OwnerOnly } from "@/components/admin/ui";
import { getAdminClosures, getAdminSettings, getMessageOverview } from "@/lib/admin-data";
import { getSender } from "@/lib/notify/providers";

export const metadata = { title: "Settings" };

export default async function SettingsAdminPage() {
  const user = await getCurrentAdmin();
  if (user?.role !== "owner") {
    return (
      <>
        <AdminPageHeader title="Settings" />
        <OwnerOnly what="salon settings" />
      </>
    );
  }
  const [settings, closures, messages] = await Promise.all([getAdminSettings(), getAdminClosures(), getMessageOverview()]);

  return (
    <>
      <AdminPageHeader title="Settings" description="Salon details shown across the site, and the rules online booking follows.">
        <Link href="/admin/team" className="link-line text-sm">Team and sign-ins</Link>
      </AdminPageHeader>
      {settings ? <SettingsForm settings={settings} /> : <LoadError />}
      {closures ? <ClosuresEditor closures={closures} /> : <LoadError />}
      {messages ? <MessagesPanel overview={messages} provider={getSender()?.name ?? null} /> : <LoadError />}
    </>
  );
}
