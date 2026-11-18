import { Check } from "lucide-react";
import { formatDuration, formatNpr, groupByCategory, type Service } from "@/lib/services";
import { cn } from "@/lib/utils";

export function ServicePicker({
  services,
  value,
  onChange,
}: {
  services: Service[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-10">
      {groupByCategory(services).map(({ category, services: items }) => (
        <div key={category}>
          <p className="label-sm mb-3">{category}</p>
          <ul className="divide-y divide-line border-y border-line">
            {items.map((service) => {
              const selected = service.id === value;
              return (
                <li key={service.id}>
                  <label
                    className={cn(
                      "grid cursor-pointer grid-cols-[1.5rem_1fr_auto] items-start gap-4 px-1 py-5 transition-colors duration-300 hover:bg-warm-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-champagne",
                      selected && "bg-warm-white",
                    )}
                  >
                    <input
                      type="radio"
                      name="service"
                      value={service.id}
                      checked={selected}
                      onChange={() => onChange(service.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1 flex size-5 items-center justify-center rounded-full border transition-colors duration-300",
                        selected ? "border-espresso bg-espresso text-warm-white" : "border-espresso/40",
                      )}
                    >
                      {selected && <Check className="pop size-3" strokeWidth={2.5} />}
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
    </div>
  );
}
