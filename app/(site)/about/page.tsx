import type { Metadata } from "next";
import Image from "next/image";
import { ArchImage } from "@/components/site/arch-image";
import { BookBand } from "@/components/site/book-band";
import { PageIntro } from "@/components/site/page-intro";
import { getServices, getSettings } from "@/lib/public-data";
import { brand, images } from "@/lib/content";
import { groupByCategory } from "@/lib/services";
import { formatOpeningHours } from "@/lib/settings";

export const metadata: Metadata = {
  title: "About",
  description: "A unisex beauty salon and spa at Naharchowk, Bypass Road, Gaidakot.",
};

export const revalidate = 300;

const principles = [
  {
    title: "Specialists, not generalists",
    text: "Each treatment is carried out by someone trained in it. Booking online matches you to them automatically.",
  },
  {
    title: "Time that is yours",
    text: "Appointments are spaced so nobody is rushed, and your slot is held for you alone.",
  },
  {
    title: "Prices you can see",
    text: "Every service is listed with its price and length before you book. You pay at the salon.",
  },
];

export default async function AboutPage() {
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  const categories = groupByCategory(services).map((g) => g.category.toLowerCase());

  return (
    <>
      <PageIntro title="About the salon">
        {settings.salon_name} is a unisex beauty salon and spa on Bypass Road in
        Naharchowk, Gaidakot.
      </PageIntro>

      {/* Story */}
      <section className="container-x grid gap-12 pb-24 md:grid-cols-12 md:gap-8 md:pb-32">
        <div className="md:col-span-5">
          <ArchImage image={images.stillLife} sizes="(min-width: 768px) 40vw, 100vw" className="aspect-[3/4]" reveal />
        </div>
        <div data-reveal className="flex flex-col justify-center md:col-span-6 md:col-start-7">
          <h2 className="display-md">Our story</h2>
          <div className="lede mt-8 space-y-6">
            <p>
              {settings.salon_name} began with a simple idea: that a beauty appointment
              in Gaidakot should feel as considered as one anywhere else. Men and women
              are equally welcome, and every visit starts on time.
            </p>
            <p>
              The salon brings {categories.length > 1 ? `${categories.slice(0, -1).join(", ")} and ${categories.at(-1)}` : categories[0] ?? "beauty"}{" "}
              treatments under one roof, so a haircut and a facial can share an afternoon.
            </p>
          </div>
        </div>
      </section>

      {/* Philosophy */}
      <section className="bg-warm-white">
        <div className="container-x section-y">
          <h2 data-reveal className="display-lg max-w-[18ch]">What every visit should feel like</h2>
          <div className="mt-14 grid gap-12 md:grid-cols-3">
            {principles.map((item) => (
              <div key={item.title} data-reveal className="border-t border-espresso pt-6">
                <h3 className="title">{item.title}</h3>
                <p className="mt-3 text-ink-muted">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The experience */}
      <section className="container-x section-y grid gap-12 md:grid-cols-12">
        <div data-reveal="image" className="relative aspect-[3/2] overflow-hidden md:col-span-7">
          <Image src={images.ritual.src} alt={images.ritual.alt} fill sizes="(min-width: 768px) 55vw, 100vw" className="object-cover" />
        </div>
        <div data-reveal className="md:col-span-4 md:col-start-9">
          <h2 className="display-md">Finding us</h2>
          <address className="lede mt-6 not-italic">
            {brand.addressLines.map((line) => (
              <span key={line} className="block">{line}</span>
            ))}
          </address>
          <p className="mt-4">Open daily, {formatOpeningHours(settings)}</p>
        </div>
      </section>

      <p className="container-x meta pb-10 text-xs">
        The story and philosophy on this page are draft copy for this demonstration, to be
        replaced with {settings.salon_name}&apos;s own words.
      </p>

      <BookBand />
    </>
  );
}
