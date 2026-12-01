"use client";

import { addClosure, removeClosure } from "@/app/admin/_actions/closures";
import type { AdminClosure } from "@/lib/admin-data";
import { DaySpans } from "./day-spans";

/** Whole days the salon is closed. Customers see them on the booking calendar. */
export function ClosuresEditor({ closures }: { closures: AdminClosure[] }) {
  return (
    <section className="mt-16" aria-labelledby="closures-heading">
      <h2 id="closures-heading" className="title">Closed days</h2>
      <p className="meta mt-1 max-w-[60ch]">
        Festivals, holidays and other days the salon is shut. Customers see them as closed on the booking
        calendar and can&apos;t book or move a booking onto them.
      </p>
      <div className="mt-6">
        <DaySpans
          idPrefix="closure"
          spans={closures.map((c) => ({ ...c, text: c.reason }))}
          onAdd={addClosure}
          onRemove={removeClosure}
          textLabel="Reason shown to customers"
          textPlaceholder="Tihar"
          empty="No closed days coming up."
          addLabel="Add closed days"
          affectedWho="these days"
        />
      </div>
    </section>
  );
}
