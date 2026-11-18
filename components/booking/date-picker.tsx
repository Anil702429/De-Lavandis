import { addDays, dayParts } from "@/lib/booking";
import { cn } from "@/lib/utils";

/** A scrollable strip of the next bookable days. */
export function DatePicker({
  today,
  days,
  value,
  onChange,
}: {
  today: string;
  days: number;
  value: string;
  onChange: (date: string) => void;
}) {
  const dates = Array.from({ length: days + 1 }, (_, i) => addDays(today, i));

  return (
    <div role="radiogroup" aria-label="Date" className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <ul className="flex gap-2 pb-2">
        {dates.map((date, i) => {
          const parts = dayParts(date);
          const selected = date === value;
          return (
            <li key={date}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${parts.weekday} ${parts.day} ${parts.month}${i === 0 ? ", today" : ""}`}
                onClick={() => onChange(date)}
                className={cn(
                  "flex h-[5.5rem] w-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-[2px] border transition-[background-color,border-color,color,transform] duration-300 active:scale-[0.96]",
                  selected
                    ? "border-espresso bg-espresso text-warm-white"
                    : "border-line bg-warm-white hover:border-espresso/50",
                )}
              >
                <span className={cn("text-xs", selected ? "text-warm-white/80" : "text-ink-muted")}>
                  {i === 0 ? "Today" : parts.weekday}
                </span>
                <span className="figure text-2xl leading-none">{parts.day}</span>
                <span className={cn("text-xs", selected ? "text-warm-white/80" : "text-ink-muted")}>{parts.month}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
