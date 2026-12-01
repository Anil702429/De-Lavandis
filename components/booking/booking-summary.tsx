import { X } from "lucide-react";
import { addMinutes, formatDateLong, formatTime } from "@/lib/booking";
import { formatBs } from "@/lib/nepali-date";
import { brand } from "@/lib/content";
import { formatDuration, formatNpr, type Service } from "@/lib/services";

export function BookingSummary({
  services,
  date,
  time,
  onRemove,
}: {
  /** Chosen services, in the order they'll be performed. */
  services: Service[];
  date: string;
  time: string;
  onRemove: (id: string) => void;
}) {
  const totalMin = services.reduce((sum, s) => sum + s.duration_min, 0);
  const totalPrice = services.reduce((sum, s) => sum + s.price_npr, 0);
  const rows = [
    { label: "Date", value: date ? `${formatDateLong(date)} (${formatBs(date)})` : undefined },
    {
      label: "Time",
      value: time && services.length ? `${formatTime(time)} – ${formatTime(addMinutes(time, totalMin))}` : undefined,
    },
    { label: "Total length", value: services.length ? formatDuration(totalMin) : undefined },
  ];

  return (
    <section aria-label="Your appointment" className="bg-warm-white p-6 md:p-8">
      <h2 className="title">Your appointment</h2>

      <h3 className="meta mt-6">{services.length > 1 ? `Treatments, in order (${services.length})` : "Treatment"}</h3>
      {services.length === 0 ? (
        <p className="fade-swap mt-2 text-ink-muted">Not chosen</p>
      ) : (
        <ol className="mt-2 divide-y divide-line border-y border-line">
          {services.map((service, i) => (
            <li key={service.id} className="rise flex items-start gap-3 py-3">
              <span className="meta w-4 shrink-0 pt-px text-sm tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block">{service.name}</span>
                <span className="meta block text-sm tabular-nums">
                  {formatDuration(service.duration_min)} · {formatNpr(service.price_npr)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onRemove(service.id)}
                aria-label={`Remove ${service.name}`}
                className="-mr-2 -mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-[2px] text-ink-muted transition-colors duration-200 hover:bg-espresso/[0.06] hover:text-espresso"
              >
                <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      )}

      <dl className="mt-4 divide-y divide-line border-b border-line">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4 py-3">
            <dt className="meta">{row.label}</dt>
            {/* Keyed by value, so each change fades in and the customer sees what updated. */}
            <dd key={row.value ?? "none"} className={row.value ? "fade-swap text-right" : "fade-swap text-right text-ink-muted"}>{row.value ?? "Not chosen"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex items-baseline justify-between">
        <span className="meta">{services.length > 1 ? "Total price" : "Price"}</span>
        <span key={totalPrice} className="figure fade-swap text-2xl">
          {services.length ? formatNpr(totalPrice) : "—"}
        </span>
      </div>
      <p className="meta mt-6">{brand.addressOneLine}</p>
    </section>
  );
}
