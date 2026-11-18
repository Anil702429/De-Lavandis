"use client";

import { Button } from "@/components/ui/button";

export default function SiteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="container-x py-24 md:py-32">
      <h1 className="display-lg max-w-[16ch]">Something went wrong loading this page.</h1>
      <p className="lede mt-6 max-w-[44ch]">Try again. If it keeps happening, please call the salon to book.</p>
      <Button className="mt-10" onClick={reset}>Try again</Button>
    </section>
  );
}
