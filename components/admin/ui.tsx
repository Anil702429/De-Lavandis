import { STATUS_LABELS, type AppointmentStatus } from "@/lib/booking";
import { cn } from "@/lib/utils";

export function AdminPageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
      <div>
        <h1 className="display-md">{title}</h1>
        {description && <p className="meta mt-2 max-w-[60ch]">{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="bg-warm-white p-6">
      <p className="meta">{label}</p>
      <p className="figure mt-2 text-[2.25rem] leading-none">{value}</p>
      {note && <p className="meta mt-2 text-xs">{note}</p>}
    </div>
  );
}

const statusStyles: Record<AppointmentStatus, string> = {
  confirmed: "bg-espresso text-warm-white",
  completed: "bg-success/12 text-success",
  cancelled: "bg-transparent text-ink-muted line-through decoration-ink-muted/60",
  no_show: "bg-danger/10 text-danger",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className={cn("inline-flex rounded-[2px] px-2 py-0.5 text-xs font-medium whitespace-nowrap", statusStyles[status])}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function DemoTag() {
  return (
    <span className="rounded-[2px] border border-champagne px-1.5 py-px text-[0.6875rem] font-medium text-ink-muted">
      Demo
    </span>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="max-w-prose border-l-2 border-champagne bg-warm-white px-5 py-4 text-ink-muted">{children}</p>;
}

export function LoadError() {
  return (
    <Notice>
      This section couldn&apos;t load from Supabase. Run the latest supabase/schema.sql in
      the SQL Editor and check the service role key in .env.local.
    </Notice>
  );
}

export function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex min-h-11 shrink-0 items-center disabled:opacity-50"
    >
      <span
        className={cn(
          "relative h-6 w-11 rounded-full border transition-colors duration-200",
          checked ? "border-espresso bg-espresso" : "border-line bg-sand",
        )}
      >
        <span
          className={cn(
            "absolute top-[3px] left-[3px] size-4 rounded-full transition-transform duration-200",
            checked ? "translate-x-5 bg-warm-white" : "bg-ink-muted",
          )}
        />
      </span>
    </button>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 text-sm text-danger">
      {message}
    </p>
  );
}
