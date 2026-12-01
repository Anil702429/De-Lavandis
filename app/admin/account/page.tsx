import Link from "next/link";
import { AccountForm } from "@/components/admin/account-form";
import { AdminPageHeader } from "@/components/admin/ui";
import { getCurrentAdmin } from "@/lib/admin-auth";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const user = (await getCurrentAdmin())!;
  return (
    <>
      <AdminPageHeader title="Your account" description={`${user.name} · ${user.email} · ${user.role === "owner" ? "Owner" : "Staff"}`}>
        {user.role === "owner" && (
          <Link href="/admin/team" className="link-line text-sm">Team and sign-ins</Link>
        )}
      </AdminPageHeader>
      <AccountForm />
    </>
  );
}
