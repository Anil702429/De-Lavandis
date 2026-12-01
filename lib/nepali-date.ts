// Bikram Sambat (BS) dates, shown beside the usual dates. Converted with the
// nepali-date-converter package (pinned to 3.4.0), whose month-length tables come from the
// published Nepali calendar; checked against the BS New Years 2080 to 2084 in the tests.
import * as converter from "nepali-date-converter";

type NepaliDateInstance = { getYear(): number; getMonth(): number; getDate(): number };
type NepaliDateClass = new (date: Date) => NepaliDateInstance;

// The package is CommonJS; depending on the bundler the class is the default export or
// the module itself.
const mod = converter as unknown as { default?: NepaliDateClass | { default?: NepaliDateClass } };
const NepaliDate = ((typeof mod.default === "function" ? mod.default : mod.default?.default) ??
  (converter as unknown as NepaliDateClass)) as NepaliDateClass;

export const BS_MONTHS = [
  "Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Ashwin",
  "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra",
] as const;

/** "YYYY-MM-DD" (AD) → its BS year, month (1–12) and day, or null outside the supported years. */
export function toBs(date: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  try {
    // Built from the calendar day itself, so the server's time zone can't shift it.
    const n = new NepaliDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
    return { year: n.getYear(), month: n.getMonth() + 1, day: n.getDate() };
  } catch {
    return null;
  }
}

/** "15 Mangsir 2083", or "" if the date can't be converted. */
export function formatBs(date: string, { year = true }: { year?: boolean } = {}) {
  const bs = toBs(date);
  return bs ? `${bs.day} ${BS_MONTHS[bs.month - 1]}${year ? ` ${bs.year}` : ""}` : "";
}
