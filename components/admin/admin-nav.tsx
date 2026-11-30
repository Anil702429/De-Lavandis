"use client";

import { CalendarDays, LayoutGrid, Settings, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const items = [
  { href: "/admin", label: "Overview", icon: LayoutGrid },
  { href: "/admin/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/admin/services", label: "Services", icon: Sparkles },
  { href: "/admin/staff", label: "Staff", icon: Users },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard">
      {/* Phones: all five tabs in one row, icon above label, nothing hidden off-screen. */}
      <ul className="grid grid-cols-5 gap-1 lg:flex lg:flex-col">
        {items.map(({ href, label, icon: Icon }) => {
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
