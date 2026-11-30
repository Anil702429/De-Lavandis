import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { PageIntro } from "@/components/site/page-intro";
import { getSettings } from "@/lib/public-data";
import { brand } from "@/lib/content";
import { telHref, whatsappHref } from "@/lib/phone";
import { formatOpeningHours } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Contact",
  description: "Address, opening hours, phone and WhatsApp for De Lavandis in Gaidakot.",
};

export const revalidate = 300;

export default async function ContactPage() {
  const settings = await getSettings();

  const rows = [
    {
      label: "Phone",
      value: (
        <a href={telHref(settings.phone)} className="link-line font-normal">{settings.phone}</a>
      ),
    },
    {
      label: "WhatsApp",
      value: (
        <a href={whatsappHref(settings.phone)} target="_blank" rel="noreferrer" className="link-line font-normal">
          Send a message <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </a>
      ),
    },
    {
      label: "Address",
      value: (
        <>
          <address className="not-italic">
            {brand.addressLines.map((line) => (
              <span key={line} className="block">{line}</span>
            ))}
          </address>
          <a href={brand.mapsUrl} target="_blank" rel="noreferrer" className="link-line font-normal">
            Get directions in Google Maps <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </a>
        </>
      ),
    },
    { label: "Opening hours", value: <p>Open daily, {formatOpeningHours(settings)}</p> },
  ];

  return (
    <>
      <PageIntro title="Contact">
        Call or message to ask a question. To book, use online booking for an
        instant confirmation.
      </PageIntro>

      <section className="container-x grid gap-12 pb-24 md:grid-cols-12 md:pb-32">
        <dl className="divide-y divide-line border-y border-line md:col-span-5">
          {rows.map((row) => (
            <div key={row.label} data-reveal className="grid gap-2 py-6 sm:grid-cols-[9rem_1fr]">
              <dt className="label-sm pt-1">{row.label}</dt>
              <dd className="text-lg">{row.value}</dd>
            </div>
          ))}
        </dl>
        <div data-reveal className="md:col-span-7">
          <iframe
            src={brand.mapsEmbedUrl}
            title={`Map showing ${settings.salon_name} in Gaidakot`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-[420px] w-full border-0 [filter:grayscale(0.9)_sepia(0.12)_contrast(0.95)] md:h-full md:min-h-[520px]"
          />
        </div>
      </section>
    </>
  );
}
