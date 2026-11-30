import type { Metadata } from "next";
import Link from "next/link";
import { BookBand } from "@/components/site/book-band";
import { PageIntro } from "@/components/site/page-intro";
import { buttonVariants } from "@/components/ui/button";
import {
  CATEGORY_INTROS,
  formatDuration,
  formatNpr,
  groupByCategory,
} from "@/lib/services";
import { getServices } from "@/lib/public-data";

export const metadata: Metadata = {
  title: "Services and prices",
  description: "Hair, skin, lash and spa treatments with prices and timings. Book any service online.",
};

export const revalidate = 300;

const slug = (category: string) => category.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default async function ServicesPage() {
  const groups = groupByCategory(await getServices());

  return (
    <>
      <PageIntro title="Services">
        Every treatment is listed with its price and length. Choose one to see the
        times that are free.
      </PageIntro>

      {groups.length === 0 ? (
        <p className="container-x lede pb-24">
          Online booking has no services listed right now. Call the salon to arrange a visit.
        </p>
      ) : (
        <>
          <nav aria-label="Service categories" className="container-x border-y border-line">
            <ul className="flex gap-8 overflow-x-auto py-4">
              {groups.map(({ category }) => (
                <li key={category}>
                  <a href={`#${slug(category)}`} className="link-line font-normal whitespace-nowrap">{category}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="container-x pb-24 md:pb-32">
            {groups.map(({ category, services }) => (
              <section
                key={category}
                id={slug(category)}
                aria-labelledby={`${slug(category)}-title`}
                className="grid scroll-mt-24 gap-8 border-b border-line py-14 md:grid-cols-12 md:py-20"
              >
                <div data-reveal className="md:col-span-4">
                  <h2 id={`${slug(category)}-title`} className="display-md">{category}</h2>
                  {CATEGORY_INTROS[category] && <p className="meta mt-3 max-w-[30ch]">{CATEGORY_INTROS[category]}</p>}
                </div>
                <ul className="divide-y divide-line md:col-span-8">
                  {services.map((service) => (
                    <li
                      key={service.id}
                      data-reveal
                      className="group relative grid gap-4 py-7 first:pt-0 after:absolute after:bottom-0 after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-espresso after:transition-transform after:duration-500 after:ease-[var(--ease-soft)] hover:after:scale-x-100 sm:grid-cols-[1fr_auto] sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 sm:justify-start">
                          <h3 className="title transition-transform duration-500 ease-[var(--ease-soft)] group-hover:translate-x-1">{service.name}</h3>
                          <p className="meta tabular-nums">
                            {formatNpr(service.price_npr)} <span aria-hidden="true">/</span>{" "}
                            {formatDuration(service.duration_min)}
                          </p>
                        </div>
                        {service.description && <p className="mt-2 max-w-[56ch] text-ink-muted">{service.description}</p>}
                      </div>
                      <Link
                        href={`/book?service=${encodeURIComponent(service.id)}`}
                        aria-label={`Book ${service.name}`}
                        className={buttonVariants({ variant: "outline", size: "sm", className: "justify-self-start group-hover:border-espresso group-hover:bg-espresso group-hover:text-warm-white" })}
                      >
                        Book
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <BookBand />
    </>
  );
}
