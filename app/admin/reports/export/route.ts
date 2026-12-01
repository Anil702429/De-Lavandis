import { getCurrentAdmin } from "@/lib/admin-auth";
import { getReportRows } from "@/lib/reports";

// The bookings in a date range as a CSV file, for a spreadsheet. Owners only.

export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COLUMNS = ["date", "time", "reference", "customer", "phone", "treatments", "status", "cancelled_by", "source", "price_npr", "paid_npr", "paid_by"];

/** One CSV field: quoted, and never read as a formula by Excel or Sheets. */
function field(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const user = await getCurrentAdmin();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (user.role !== "owner") return new Response("Only an owner can export bookings.", { status: 403 });

  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to) || to < from) return new Response("Choose a valid date range.", { status: 400 });

  const rows = await getReportRows(from, to);
  if (!rows) return new Response("The bookings couldn't be loaded.", { status: 500 });

  // A byte-order mark so Excel opens it as UTF-8 (names in Devanagari stay readable).
  const csv = "﻿" + [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => field(r[c])).join(","))].join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="de-lavandis-bookings-${from}-to-${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
