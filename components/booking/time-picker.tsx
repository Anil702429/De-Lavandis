import { formatTime } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { stagger } from "@/lib/motion";

type Slots =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; slots: string[] }
  | { state: "error"; message: string };

const PERIODS = [
  { label: "Morning", test: (t: string) => t < "12:00" },
  { label: "Afternoon", test: (t: string) => t >= "12:00" && t < "17:00" },
  { label: "Evening", test: (t: string) => t >= "17:00" },
];

export function TimePicker({
  hasService,
  slots,
  value,
  onChange,
  onRetry,
}: {
  hasService: boolean;
  slots: Slots;
  value: string;
  onChange: (time: string) => void;
  onRetry: () => void;
}) {
  if (!hasService) {
    return <p className="meta">Choose a treatment to see free times.</p>;
  }

  if (slots.state === "loading" || slots.state === "idle") {
    return (
      <div aria-busy="true" aria-label="Loading free times" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="h-12 animate-pulse bg-sand/70" />
        ))}
      </div>
    );
  }

  if (slots.state === "error") {
    return (
      <div role="alert">
        <p className="text-danger">{slots.message}</p>
        <button type="button" onClick={onRetry} className="link-line mt-2">
          Try again
        </button>
      </div>
    );
  }

  if (slots.slots.length === 0) {
    return (
      <p className="lede rise border-l-2 border-champagne pl-4">
        No free times on this day for everything you chose. Choose another date above.
      </p>
    );
  }

  // Each freshly loaded set of times rises in, in reading order.
  let order = 0;
  return (
    <div role="radiogroup" aria-label="Time" className="space-y-6">
      {PERIODS.map(({ label, test }) => {
        const times = slots.slots.filter(test);
        if (times.length === 0) return null;
        return (
          <div key={label}>
            <p className="label-sm mb-3">{label}</p>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {times.map((time) => {
                const selected = time === value;
                return (
                  <li key={time} className="rise" style={stagger(order++)}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChange(time)}
                      className={cn(
                        "h-12 w-full rounded-[2px] border text-[0.9375rem] tabular-nums transition-[background-color,border-color,color,transform] duration-300 active:scale-[0.96]",
                        selected
                          ? "border-espresso bg-espresso text-warm-white"
                          : "border-line bg-warm-white hover:border-espresso/50",
                      )}
                    >
                      {formatTime(time)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
