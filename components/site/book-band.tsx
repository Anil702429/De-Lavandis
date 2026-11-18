import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** The closing call to book, shared by the inner pages. */
export function BookBand() {
  return (
    <section className="bg-sand">
      <div className="container-x flex flex-col items-start gap-8 py-20 md:flex-row md:items-end md:justify-between md:py-24">
        <h2 data-reveal className="display-lg max-w-[16ch]">See today&apos;s free times and reserve yours.</h2>
        <Link data-reveal href="/book" className={buttonVariants({ size: "lg" })}>
          Book an appointment
        </Link>
      </div>
    </section>
  );
}
