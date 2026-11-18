"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { stagger } from "@/lib/motion";
import { cn } from "@/lib/utils";

const links = [
  { href: "/services", label: "Services" },
  { href: "/about", label: "About" },
  { href: "/gallery", label: "Gallery" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ name }: { name: string }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // A native modal dialog: it traps focus, closes on Escape and hides the page from screen readers.
  const openMenu = () => menu.current?.showModal();
  const closeMenu = () => menu.current?.close();

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,border-color] duration-300",
        scrolled
          ? "border-b border-line/80 bg-ivory/92 backdrop-blur-md"
          : "border-b border-transparent",
      )}
    >
      <div className="container-x flex h-[72px] items-center gap-10 md:h-20">
        <Link href="/" className="font-display mr-auto text-[1.65rem] leading-none tracking-[-0.01em]">
          {name}
        </Link>

        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex items-center gap-9">
            {links.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className="link-line text-[0.9375rem] font-normal aria-[current=page]:bg-[length:100%_1px]"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <Link
          href="/book"
          // cn merges the classes, so `hidden` wins over the button's own `inline-flex` on phones.
          className={cn(buttonVariants({ size: "sm" }), "hidden sm:inline-flex")}
        >
          Book an appointment
        </Link>

        <button
          type="button"
          onClick={openMenu}
          aria-label="Open menu"
          className="-mr-2 inline-flex size-11 items-center justify-center md:hidden"
        >
          <Menu className="size-6" strokeWidth={1.25} aria-hidden="true" />
        </button>
      </div>

      <dialog
        ref={menu}
        aria-label="Menu"
        className="motion-dialog m-0 h-dvh max-h-none w-screen max-w-none bg-ivory p-0 text-espresso backdrop:bg-espresso/20"
      >
        <div className="container-x flex h-[72px] items-center justify-between">
          <span className="font-display text-[1.65rem] leading-none">{name}</span>
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className="-mr-2 inline-flex size-11 items-center justify-center"
          >
            <X className="size-6" strokeWidth={1.25} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Menu" className="container-x mt-10">
          <ul className="dialog-stagger divide-y divide-line border-y border-line">
            {[{ href: "/", label: "Home" }, ...links].map(({ href, label }, i) => (
              <li key={href} style={stagger(i)}>
                <Link
                  href={href}
                  onClick={closeMenu}
                  className="font-display flex min-h-16 items-center text-[2.25rem] leading-none font-light transition-transform duration-300 ease-[var(--ease-soft)] hover:translate-x-2 focus-visible:translate-x-2"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="dialog-stagger">
            <Link
              href="/book"
              onClick={closeMenu}
              style={stagger(links.length + 1)}
              className={buttonVariants({ size: "lg", className: "mt-10 w-full" })}
            >
              Book an appointment
            </Link>
          </div>
        </nav>
      </dialog>
    </header>
  );
}
