"use client";

import { CalendarDays, CalendarRange, LayoutGrid, Settings, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const items = [
  { href: "/admin", label: "Overview", icon: LayoutGrid, ownerOnly: false },
  { href: "/admin/bookings", label: "Bookings", icon: CalendarDays, ownerOnly: false },
  { href: "/admin/calendar", label: "Calendar", icon: CalendarRange, ownerOnly: false },
  { href: "/admin/services", label: "Services", icon: Sparkles, ownerOnly: true },
  { href: "/admin/staff", label: "Staff", icon: Users, ownerOnly: true },
  { href: "/admin/settings", label: "Settings", icon: Settings, ownerOnly: true },
];

export function AdminNav({ isOwner }: { isOwner: boolean }) {
  const pathname = usePathname();
  const visible = items.filter((item) => isOwner || !item.ownerOnly);

  return (
    <nav aria-label="Dashboard">
      {/* Phones: every tab in one row, icon above label, nothing hidden off-screen. */}
      <ul className={cn("grid gap-1 lg:flex lg:flex-col", visible.length === 6 ? "grid-cols-6" : "grid-cols-3")}>
        {visible.map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-[2px] px-1 text-[0.75rem] whitespace-nowrap transition-colors duration-200",
                  "sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-[0.9375rem] lg:justify-start lg:gap-3",
                  active ? "bg-espresso text-warm-white" : "text-espresso hover:bg-espresso/[0.06]",
                )}
              >
                <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
