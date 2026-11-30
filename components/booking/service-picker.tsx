import { formatDuration, formatNpr, groupByCategory, type Service } from "@/lib/services";
import { cn } from "@/lib/utils";

/**
 * Choose one or more treatments. They are performed in the order chosen, so each
 * selected treatment shows its place in that order.
 */
export function ServicePicker({
  services,
  value,
  max,
  onToggle,
}: {
  services: Service[];
  value: string[];
  max: number;
  onToggle: (id: string) => void;
}) {
  const full = value.length >= max;
  return (
    <div className="space-y-10">
      <p className="meta">
        Choose one or more. They&apos;re done one after another, in the order you pick them.
      </p>
      {groupByCategory(services).map(({ category, services: items }) => (
        <div key={category}>
          <p className="label-sm mb-3">{category}</p>
          <ul className="divide-y divide-line border-y border-line">
            {items.map((service) => {
              const order = value.indexOf(service.id);
              const selected = order >= 0;
              const disabled = !selected && full;
              return (
                <li key={service.id}>
                  <label
                    className={cn(
                      "grid cursor-pointer grid-cols-[1.5rem_1fr_auto] items-start gap-4 px-1 py-5 transition-colors duration-300 hover:bg-warm-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-champagne",
                      selected && "bg-warm-white",
                      disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
                    )}
                  >
                    <input
                      type="checkbox"
                      name="service"
                      value={service.id}
                      checked={selected}
                      disabled={disabled}
                      onChange={() => onToggle(service.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1 flex size-5 items-center justify-center rounded-[2px] border text-[0.6875rem] font-medium tabular-nums transition-colors duration-300",
                        selected ? "border-espresso bg-espresso text-warm-white" : "border-espresso/40",
                      )}
                    >
                      {selected && <span className="pop">{order + 1}</span>}
                    </span>
                    <span>
                      <span className="block text-lg">{service.name}</span>
                      {service.description && (
                        <span className="meta mt-1 block max-w-[52ch]">{service.description}</span>
                      )}
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block">{formatNpr(service.price_npr)}</span>
                      <span className="meta block">{formatDuration(service.duration_min)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {full && (
        <p role="status" className="meta">
          That&apos;s the most for one booking ({max}). Remove one to choose another.
        </p>
      )}
    </div>
  );
}
