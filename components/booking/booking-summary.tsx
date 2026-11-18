import { formatDateLong, formatTime } from "@/lib/booking";
import { brand } from "@/lib/content";
import { formatDuration, formatNpr, type Service } from "@/lib/services";

export function BookingSummary({
  service,
  date,
  time,
}: {
  service: Service | null;
  date: string;
  time: string;
}) {
  const rows = [
    { label: "Treatment", value: service?.name },
    { label: "Date", value: date ? formatDateLong(date) : undefined },
    { label: "Time", value: time ? formatTime(time) : undefined },
    { label: "Length", value: service ? formatDuration(service.duration_min) : undefined },
  ];

  return (
    <section aria-label="Your appointment" className="bg-warm-white p-6 md:p-8">
      <h2 className="title">Your appointment</h2>
      <dl className="mt-6 divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4 py-3">
            <dt className="meta">{row.label}</dt>
            {/* Keyed by value, so each change fades in and the customer sees what updated. */}
            <dd key={row.value ?? "none"} className={row.value ? "fade-swap text-right" : "fade-swap text-right text-ink-muted"}>{row.value ?? "Not chosen"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex items-baseline justify-between">
        <span className="meta">Price</span>
        <span key={service?.id ?? "none"} className="figure fade-swap text-2xl">
          {service ? formatNpr(service.price_npr) : "—"}
        </span>
      </div>
      <p className="meta mt-6">{brand.addressOneLine}</p>
    </section>
  );
}
