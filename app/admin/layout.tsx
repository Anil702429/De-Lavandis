import { ChartColumn, ExternalLink, KeyRound, LogOut, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/admin-nav";
import { LoginForm } from "@/components/admin/login-form";
import { Notice } from "@/components/admin/ui";
import { getSettings } from "@/lib/public-data";
import { anyAdminExists, getCurrentAdmin } from "@/lib/admin-auth";
import { getAdminDb } from "@/lib/db";
import { logout } from "./_actions/session";

export const metadata: Metadata = {
  title: { default: "Owner dashboard", template: "%s | Owner dashboard" },
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const settings = await getSettings();
  const user = await getCurrentAdmin();
  if (!user) return <LoginForm salonName={settings.salon_name} noAccounts={(await anyAdminExists()) === false} />;
  const isOwner = user.role === "owner";

  return (
    <div className="min-h-dvh bg-ivory lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="border-b border-line bg-warm-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 pt-5 lg:block lg:px-6 lg:pt-8">
          <div>
            <p className="font-display text-[1.6rem] leading-none">{settings.salon_name}</p>
            <Link href="/admin/account" className="meta mt-1 block text-xs hover:text-espresso">
              {user.name} · {isOwner ? "Owner" : "Staff"}
            </Link>
          </div>
          <form action={logout} className="lg:hidden">
            <button type="submit" className="meta inline-flex min-h-11 items-center gap-2 hover:text-espresso">
              <LogOut className="size-4" strokeWidth={1.5} aria-hidden="true" /> Sign out
            </button>
          </form>
        </div>
        <div className="px-3 py-3 lg:mt-10 lg:flex-1 lg:px-4">
          <AdminNav isOwner={isOwner} />
        </div>
        <div className="hidden space-y-1 border-t border-line px-4 py-5 lg:block">
          {isOwner && (
            <Link href="/admin/reports" className="meta flex min-h-11 items-center gap-3 px-3 hover:text-espresso">
              <ChartColumn className="size-4" strokeWidth={1.5} aria-hidden="true" /> Reports
            </Link>
          )}
          {isOwner && (
            <Link href="/admin/team" className="meta flex min-h-11 items-center gap-3 px-3 hover:text-espresso">
              <UsersRound className="size-4" strokeWidth={1.5} aria-hidden="true" /> Team and sign-ins
            </Link>
          )}
          <Link href="/admin/account" className="meta flex min-h-11 items-center gap-3 px-3 hover:text-espresso">
            <KeyRound className="size-4" strokeWidth={1.5} aria-hidden="true" /> Your account
          </Link>
          <Link href="/" target="_blank" className="meta flex min-h-11 items-center gap-3 px-3 hover:text-espresso">
            <ExternalLink className="size-4" strokeWidth={1.5} aria-hidden="true" /> View site
          </Link>
          <form action={logout}>
            <button type="submit" className="meta flex min-h-11 w-full items-center gap-3 px-3 hover:text-espresso">
              <LogOut className="size-4" strokeWidth={1.5} aria-hidden="true" /> Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="min-w-0 px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
        <div className="mx-auto max-w-6xl">
          {getAdminDb() ? (
            children
          ) : (
            <Notice>
              The dashboard can&apos;t load yet. Add DATABASE_URL_ADMIN to .env.local,
              then restart the app. See README.md for setting up local PostgreSQL.
            </Notice>
          )}
        </div>
      </main>
    </div>
  );
}
