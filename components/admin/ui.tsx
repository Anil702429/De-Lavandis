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

export function Stat({
  label,
  value,
  unit,
  note,
}: {
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
}) {
  return (
    <div className="bg-warm-white p-4 sm:p-6">
      <p className="meta text-sm sm:text-base">{label}</p>
      <p className="figure mt-2 text-[1.75rem] leading-none tabular-nums sm:text-[2.25rem]">
        {unit && <span className="mr-1.5 align-[0.2em] text-xs tracking-[0.08em] text-ink-muted sm:text-sm">{unit}</span>}
        {value}
      </p>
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

/** Shown on owner-only pages to staff accounts. The server actions enforce the same rule. */
export function OwnerOnly({ what }: { what: string }) {
  return <Notice>Only an owner can manage {what}. Ask an owner if something here needs changing.</Notice>;
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="max-w-prose border-l-2 border-champagne bg-warm-white px-5 py-4 text-ink-muted">{children}</p>;
}

export function LoadError() {
  return (
    <Notice>
      This section couldn&apos;t load from the database. Check that PostgreSQL is running,
      that database/schema.sql has been run, and that DATABASE_URL_ADMIN in .env.local
      signs in as delavandis_admin.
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

/** Field-level validation message; pair with aria-invalid and aria-describedby on the input. */
export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {message}
    </p>
  );
}

/**
 * The line beside a save button: confirms a save, or flags unsaved edits.
 * Always rendered, so screen readers announce changes in the live region.
 */
export function SaveStatus({
  saved,
  dirty,
  savedText = "Saved",
  className,
}: {
  saved: boolean;
  dirty?: boolean;
  savedText?: string;
  className?: string;
}) {
  return (
    <span role="status" aria-live="polite" className={cn("text-sm", className)}>
      {saved ? (
        <span className="pop inline-flex items-center gap-1.5 text-success">
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
            <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {savedText}
        </span>
      ) : dirty ? (
        <span className="inline-flex items-center gap-1.5 text-ink-muted">
          <span className="size-1.5 rounded-full bg-champagne" aria-hidden="true" />
          Unsaved changes
        </span>
      ) : null}
    </span>
  );
}

/** A quiet warning about real configuration gaps, such as a service nobody performs. */
export function Caution({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-start gap-2 text-sm text-[#7a5a2e]", className)}>
      <span className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-champagne" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
