// Whole days the salon is closed. Shared by the booking calendar and the dashboard.

export type Closure = { starts_on: string; ends_on: string; reason: string };

/** The closure covering `date` ("YYYY-MM-DD"), if any. */
export function closureOn(date: string, closures: Closure[]) {
  return closures.find((c) => c.starts_on <= date && date <= c.ends_on) ?? null;
}
