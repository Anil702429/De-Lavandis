import { getAdminDb, getPublicDb } from "@/lib/db";

// For uptime monitoring: 200 when the site can reach its database as both the public site
// and the dashboard, 503 otherwise. It reveals nothing else: no versions, counts or errors.

export const dynamic = "force-dynamic";

async function reachable(db: ReturnType<typeof getPublicDb>) {
  if (!db) return false;
  const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000));
  const check = db.query<{ ok: number }>("select 1 as ok").then((r) => !r.error && r.data[0]?.ok === 1);
  return Promise.race([check, timeout]);
}

export async function GET() {
  const [site, dashboard] = await Promise.all([reachable(getPublicDb()), reachable(getAdminDb())]);
  const ok = site && dashboard;
  return Response.json({ status: ok ? "ok" : "unavailable" }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
