import { addDays, dayParts } from "@/lib/booking";
import { closureOn, type Closure } from "@/lib/closures";
import { cn } from "@/lib/utils";

/** A scrollable strip of the next bookable days. Days the salon is closed can't be chosen. */
export function DatePicker({
  today,
  days,
  value,
  onChange,
  closures = [],
}: {
  today: string;
  days: number;
  value: string;
  onChange: (date: string) => void;
  closures?: Closure[];
}) {
  const dates = Array.from({ length: days + 1 }, (_, i) => addDays(today, i));
  const last = dates[dates.length - 1];
  const shown = closures.filter((c) => c.ends_on >= today && c.starts_on <= last);

  return (
    <div>
    <div role="radiogroup" aria-label="Date" className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <ul className="flex gap-2 pb-2">
        {dates.map((date, i) => {
          const parts = dayParts(date);
          const selected = date === value;
          const closed = closureOn(date, closures);
          return (
            <li key={date}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!!closed}
                data-closed={closed ? "" : undefined}
                aria-label={`${parts.weekday} ${parts.day} ${parts.month}${i === 0 ? ", today" : ""}${closed ? `, closed${closed.reason ? ` for ${closed.reason}` : ""}` : ""}`}
                onClick={() => onChange(date)}
                className={cn(
                  "flex h-[5.5rem] w-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-[2px] border transition-[background-color,border-color,color,transform] duration-300",
                  closed
                    ? "cursor-not-allowed border-dashed border-line bg-transparent text-ink-muted/60"
                    : selected
                      ? "border-espresso bg-espresso text-warm-white active:scale-[0.96]"
                      : "border-line bg-warm-white hover:border-espresso/50 active:scale-[0.96]",
                )}
              >
                <span className={cn("text-xs", selected && !closed ? "text-warm-white/80" : "text-ink-muted")}>
                  {i === 0 ? "Today" : parts.weekday}
                </span>
                <span className={cn("figure text-2xl leading-none", closed && "line-through decoration-1")}>{parts.day}</span>
                <span className={cn("text-xs", selected && !closed ? "text-warm-white/80" : "text-ink-muted")}>
                  {closed ? "Closed" : parts.month}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
      {shown.length > 0 && (
        <ul className="meta mt-3 space-y-1 text-sm" data-closures>
          {shown.map((c) => (
            <li key={`${c.starts_on}-${c.ends_on}`}>
              Closed {formatSpan(c.starts_on, c.ends_on)}{c.reason ? ` for ${c.reason}` : ""}.
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatSpan(from: string, to: string) {
  const f = dayParts(from);
  if (from === to) return `${f.weekday} ${f.day} ${f.month}`;
  const t = dayParts(to);
  return `${f.weekday} ${f.day} ${f.month} – ${t.weekday} ${t.day} ${t.month}`;
}
