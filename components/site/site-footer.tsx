import Link from "next/link";
import { brand, DEMO_IMAGERY_NOTE } from "@/lib/content";
import { telHref, whatsappHref } from "@/lib/phone";
import { formatOpeningHours, type SalonSettings } from "@/lib/settings";

export function SiteFooter({ settings }: { settings: SalonSettings }) {
  return (
    <footer className="border-t border-line bg-ivory">
      <div className="container-x grid gap-12 py-16 md:grid-cols-12 md:py-20">
        <div className="md:col-span-5">
          <p className="font-display text-[2.5rem] leading-none font-light">{settings.salon_name}</p>
          <p className="meta mt-3">{brand.descriptor}</p>
        </div>

        <div className="md:col-span-3">
          <h2 className="label-sm">Visit</h2>
          <address className="mt-3 not-italic">
            {brand.addressLines.map((line) => (
              <span key={line} className="block">{line}</span>
            ))}
          </address>
          <p className="mt-3">Open daily, {formatOpeningHours(settings)}</p>
        </div>

        <div className="md:col-span-2">
          <h2 className="label-sm">Contact</h2>
          <ul className="mt-3">
            <li><a href={telHref(settings.phone)} className="link-line min-h-9 font-normal">{settings.phone}</a></li>
            <li><a href={whatsappHref(settings.phone)} target="_blank" rel="noreferrer" className="link-line min-h-9 font-normal">WhatsApp</a></li>
            <li><a href={brand.mapsUrl} target="_blank" rel="noreferrer" className="link-line min-h-9 font-normal">Directions</a></li>
          </ul>
        </div>

        <div className="md:col-span-2">
          <h2 className="label-sm">Explore</h2>
          <ul className="mt-3">
            {[["/services", "Services"], ["/about", "About"], ["/gallery", "Gallery"], ["/book", "Book"]].map(([href, label]) => (
              <li key={href}><Link href={href} className="link-line min-h-9 font-normal">{label}</Link></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="container-x flex flex-col gap-2 border-t border-line py-6 text-sm text-ink-muted md:flex-row md:justify-between">
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <span>© {new Date().getFullYear()} {settings.salon_name}</span>
          <Link href="/privacy" className="link-line font-normal">Privacy</Link>
          <Link href="/terms" className="link-line font-normal">Booking terms</Link>
        </p>
        <p>{DEMO_IMAGERY_NOTE}</p>
      </div>
    </footer>
  );
}
