import { ArrowRight, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ArchImage } from "@/components/site/arch-image";
import { buttonVariants } from "@/components/ui/button";
import { getServices, getSettings } from "@/lib/public-data";
import { brand, DEMO_IMAGERY_NOTE, galleryImages, images, testimonials } from "@/lib/content";
import { stagger } from "@/lib/motion";
import { telHref, whatsappHref } from "@/lib/phone";
import {
  CATEGORY_INTROS,
  formatDuration,
  formatNpr,
  groupByCategory,
} from "@/lib/services";
import { formatOpeningHours } from "@/lib/settings";

// Admin edits refresh this page immediately; direct database edits within five minutes.
export const revalidate = 300;

const visitSteps = [
  {
    title: "Choose your treatment",
    text: "Hair, skin, lash and spa services, each with its price and how long it takes.",
  },
  {
    title: "Reserve a time",
    text: "Pick a day and see the times that are genuinely free. A specialist is matched to you.",
  },
  {
    title: "Arrive and unwind",
    text: "Your appointment is held under your name with a booking reference. Pay at the salon.",
  },
];

export default async function HomePage() {
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  const groups = groupByCategory(services);
  const [featuredQuote, ...otherQuotes] = testimonials;

  return (
    <>
      {/* Hero */}
      <section className="container-x grid items-end gap-12 pt-10 pb-20 md:grid-cols-12 md:gap-8 md:pt-16 md:pb-28">
        <div className="md:col-span-7 md:pb-8">
          <p className="label-sm enter" style={stagger(0)}>{brand.descriptor}, Gaidakot</p>
          <h1 className="display-xl enter-headline mt-6 max-w-[11ch]" style={stagger(1)}>{settings.tagline}</h1>
          <p className="lede enter mt-8 max-w-[44ch]" style={stagger(3)}>
            Hair, skin, lash and spa treatments at Naharchowk, Bypass Road. Choose a
            service and reserve your time online in under a minute.
          </p>
          <div style={stagger(4)} className="enter mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link href="/book" className={buttonVariants({ size: "lg" })}>
              Book an appointment
            </Link>
            <Link href="/services" className="link-line">
              View services <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
          <p className="meta enter mt-10 flex items-center gap-2" style={stagger(5)}>
            <Star className="size-4 fill-champagne text-champagne" aria-hidden="true" />
            Rated {brand.rating.value} on {brand.rating.source} from {brand.rating.count} reviews
          </p>
        </div>
        <div className="relative md:col-span-5">
          <div aria-hidden="true" style={stagger(7)} className="arch enter absolute -right-4 -bottom-4 hidden h-full w-full bg-sand md:block" />
          <ArchImage image={images.hero} sizes="(min-width: 768px) 40vw, 100vw" priority className="enter-image relative" style={stagger(2)} />
        </div>
      </section>

      {/* Brand introduction */}
      <section className="border-t border-line">
        <div className="container-x section-y grid gap-12 md:grid-cols-12">
          <p data-reveal className="label-sm md:col-span-3">The salon</p>
          <div className="md:col-span-9">
            <p data-reveal className="display-md max-w-[28ch]">
              A unisex salon and spa for Gaidakot, where every visit is unhurried,
              every price is clear, and booking takes a minute.
            </p>
            <div data-reveal className="mt-14 grid gap-10 sm:grid-cols-2 lg:max-w-4xl">
              <p className="lede">
                From a quick haircut to a full-body massage, each booking is
                matched to a specialist who offers that treatment, and the time
                is held for you alone.
              </p>
              <Link href="/about" className="link-line self-end justify-self-start">
                About {settings.salon_name} <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Featured services */}
      <section className="bg-warm-white">
        <div className="container-x section-y">
          <div data-reveal className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="display-lg">Services</h2>
            <Link href="/services" className="link-line">
              Full menu <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-14 grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map(({ category, services: items }) => (
              <div key={category} data-reveal className="border-t border-espresso pt-6">
                <h3 className="title">{category}</h3>
                {CATEGORY_INTROS[category] && <p className="meta mt-2">{CATEGORY_INTROS[category]}</p>}
                <ul className="mt-6 space-y-4">
                  {items.map((service) => (
                    <li key={service.id}>
                      <Link
                        href={`/book?service=${encodeURIComponent(service.id)}`}
                        className="group flex items-baseline justify-between gap-4"
                      >
                        <span className="underline-offset-4 transition-colors group-hover:underline">{service.name}</span>
                        <span className="meta shrink-0 tabular-nums transition-colors duration-300 group-hover:text-espresso">{formatNpr(service.price_npr)}</span>
                      </Link>
                      <p className="meta">{formatDuration(service.duration_min)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The experience */}
      <section className="bg-espresso text-warm-white">
        <div className="container-x section-y grid gap-14 md:grid-cols-12 md:gap-10">
          <div data-reveal="image" className="relative aspect-[4/3] overflow-hidden md:col-span-7 md:aspect-auto md:min-h-[560px]">
            <Image src={images.ritual.src} alt={images.ritual.alt} fill sizes="(min-width: 768px) 55vw, 100vw" className="object-cover" />
          </div>
          <div className="flex flex-col justify-center md:col-span-5 md:pl-6">
            <h2 data-reveal className="display-lg">Your visit</h2>
            <ol className="mt-12 space-y-10">
              {visitSteps.map((step, index) => (
                <li key={step.title} data-reveal className="grid grid-cols-[3rem_1fr] gap-4 border-t border-warm-white/20 pt-6">
                  <span className="font-display text-2xl text-champagne">{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <h3 className="text-lg font-medium">{step.title}</h3>
                    <p className="mt-2 text-warm-white/75">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Gallery preview */}
      <section className="container-x section-y">
        <div className="grid gap-4 md:grid-cols-12 md:gap-6">
          <div data-reveal className="flex flex-col justify-between gap-8 md:col-span-4 md:pr-6">
            <div>
              <h2 className="display-lg">Gallery</h2>
              <p className="lede mt-6">Hair, skin and spa work, in pictures.</p>
            </div>
            <div>
              <Link href="/gallery" className="link-line">
                See the gallery <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
              <p className="meta mt-4 max-w-[34ch] text-xs">{DEMO_IMAGERY_NOTE}</p>
            </div>
          </div>
          {[galleryImages[1], galleryImages[2], galleryImages[3]].map((image, index) => (
            <Link
              key={image.src}
              href="/gallery"
              data-reveal="image"
              className={`group relative block overflow-hidden bg-sand ${index === 0 ? "aspect-[4/5] md:col-span-4 md:row-span-2" : "aspect-[4/3] md:col-span-4"}`}
            >
              <Image src={image.src} alt={image.alt} fill sizes="(min-width: 768px) 33vw, 100vw" className="img-hover object-cover" />
            </Link>
          ))}
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-t border-line bg-warm-white">
        <div className="container-x section-y">
          <figure data-reveal className="max-w-5xl">
            <blockquote className="display-lg italic">&ldquo;{featuredQuote.quote}&rdquo;</blockquote>
            <figcaption className="meta mt-6">{featuredQuote.name}</figcaption>
          </figure>
          <div className="mt-16 grid gap-10 border-t border-line pt-10 md:grid-cols-3">
            {otherQuotes.map((item) => (
              <figure key={item.name} data-reveal>
                <blockquote className="title italic">&ldquo;{item.quote}&rdquo;</blockquote>
                <figcaption className="meta mt-3">{item.name}</figcaption>
              </figure>
            ))}
            <div data-reveal className="md:border-l md:border-line md:pl-10">
              <p className="figure text-6xl leading-none font-extralight">{brand.rating.value}</p>
              <p className="meta mt-3">
                Average rating on {brand.rating.source}, from {brand.rating.count} reviews
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Location and contact */}
      <section className="container-x section-y grid gap-12 md:grid-cols-12">
        <div data-reveal className="md:col-span-5">
          <h2 className="display-lg">Visit us</h2>
          <dl className="mt-12 space-y-8">
            <div>
              <dt className="label-sm">Address</dt>
              <dd className="mt-2">
                {brand.addressLines.map((line) => (
                  <span key={line} className="block">{line}</span>
                ))}
                <a href={brand.mapsUrl} target="_blank" rel="noreferrer" className="link-line mt-1">
                  Get directions <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
                </a>
              </dd>
            </div>
            <div>
              <dt className="label-sm">Opening hours</dt>
              <dd className="mt-2">Open daily, {formatOpeningHours(settings)}</dd>
            </div>
            <div>
              <dt className="label-sm">Phone and WhatsApp</dt>
              <dd className="mt-2 flex flex-wrap gap-x-8">
                <a href={telHref(settings.phone)} className="link-line font-normal">{settings.phone}</a>
                <a href={whatsappHref(settings.phone)} target="_blank" rel="noreferrer" className="link-line font-normal">Message on WhatsApp</a>
              </dd>
            </div>
          </dl>
        </div>
        <div data-reveal className="md:col-span-7">
          <iframe
            src={brand.mapsEmbedUrl}
            title={`Map showing ${settings.salon_name} in Gaidakot`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-[380px] w-full border-0 [filter:grayscale(0.9)_sepia(0.12)_contrast(0.95)] md:h-full md:min-h-[460px]"
          />
        </div>
      </section>

      {/* Booking call to action */}
      <section className="bg-sand">
        <div className="container-x grid gap-10 py-20 md:grid-cols-12 md:items-end md:py-28">
          <h2 data-reveal className="display-xl md:col-span-8">Reserve your time.</h2>
          <div data-reveal className="md:col-span-4">
            <p className="lede">Live availability, an instant confirmation, and no account needed.</p>
            <Link href="/book" className={buttonVariants({ size: "lg", className: "mt-8 w-full sm:w-auto" })}>
              Book an appointment
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
