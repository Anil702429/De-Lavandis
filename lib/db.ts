import "server-only";

import { Pool, types } from "pg";

// Connection pools for local PostgreSQL. Server-only: the `server-only` import makes the
// build fail if a client component pulls this file in, and the connection strings have
// no NEXT_PUBLIC_ prefix, so they are never sent to the browser.
//
//   DATABASE_URL_PUBLIC  connects as delavandis_anon   (public website)
//   DATABASE_URL_ADMIN   connects as delavandis_admin  (owner dashboard)
//
// Every query goes through `query(sql, params)` with $1, $2... placeholders, so values
// are always sent separately from the SQL text.

// Keep dates and times as text, as the rest of the app expects. Without this, `date`
// columns become JavaScript Dates in the server's own timezone and can shift by a day.
types.setTypeParser(types.builtins.DATE, (value) => value);
types.setTypeParser(types.builtins.TIMESTAMP, (value) => value);
types.setTypeParser(types.builtins.TIMESTAMPTZ, (value) => new Date(isoFromPg(value)).toISOString());
types.setTypeParser(types.builtins.INT8, (value) => Number(value));

/** "2026-11-18 05:15:00+00" or "...+05:45" → a string Date can parse everywhere. */
function isoFromPg(value: string) {
  return value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
}

export type DbError = { code?: string; message: string };
export type DbResult<T> = { data: T[]; error: null } | { data: null; error: DbError };
export type Db = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<DbResult<T>> };

type Kind = "public" | "admin";

const SETTINGS: Record<Kind, { env: string; role: string }> = {
  public: { env: "DATABASE_URL_PUBLIC", role: "delavandis_anon" },
  admin: { env: "DATABASE_URL_ADMIN", role: "delavandis_admin" },
};

// One pool per role for the whole server process, surviving hot reloads in dev.
const globals = globalThis as unknown as { __delavandisDb?: Partial<Record<Kind, { pool: Pool; checked: Promise<string | null> }>> };
globals.__delavandisDb ??= {};

function connectionString(kind: Kind) {
  const value = process.env[SETTINGS[kind].env] ?? "";
  if (!/^postgres(ql)?:\/\//.test(value) || value.includes("your-password")) return null;
  return value;
}

/**
 * Refuses to use a connection that signs in as the wrong role, or as any role with
 * superuser or bypass-RLS rights. Returns a reason when refused, otherwise null.
 */
async function checkRole(pool: Pool, kind: Kind): Promise<string | null> {
  const expected = SETTINGS[kind].role;
  try {
    const { rows } = await pool.query<{ name: string; super: boolean; bypass: boolean }>(
      "select current_user as name, rolsuper as super, rolbypassrls as bypass from pg_roles where rolname = current_user",
    );
    const me = rows[0];
    if (!me) return "could not identify the database role";
    if (me.super || me.bypass) return `${SETTINGS[kind].env} signs in with superuser or bypass-RLS rights. Use ${expected}.`;
    if (me.name !== expected) return `${SETTINGS[kind].env} signs in as ${me.name}. It must sign in as ${expected}.`;
    return null;
  } catch (error) {
    return `could not connect (${(error as Error).message})`;
  }
}

function entry(kind: Kind) {
  const existing = globals.__delavandisDb![kind];
  if (existing) return existing;
  const url = connectionString(kind);
  if (!url) return null;
  const pool = new Pool({
    connectionString: url,
    max: kind === "public" ? 10 : 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // Let `next build` and scripts exit without waiting for idle connections.
    allowExitOnIdle: true,
    application_name: `de-lavandis-${kind}`,
  });
  // An idle connection dropping (for example, the server restarting) must not crash the app.
  pool.on("error", (error) => console.error(`Database pool (${kind}) error:`, error.message));
  const created = { pool, checked: checkRole(pool, kind) };
  globals.__delavandisDb![kind] = created;
  return created;
}

function makeDb(kind: Kind): Db | null {
  if (!connectionString(kind)) return null;
  return {
    async query<T>(sql: string, params: unknown[] = []): Promise<DbResult<T>> {
      const current = entry(kind);
      if (!current) return { data: null, error: { message: "Database is not configured." } };
      const refused = await current.checked;
      if (refused) {
        // Allow a retry later (for example, after the database comes back up).
        if (refused.startsWith("could not connect") && globals.__delavandisDb![kind] === current) {
          delete globals.__delavandisDb![kind];
          current.pool.end().catch(() => {});
        }
        return { data: null, error: { message: `Database connection refused: ${refused}` } };
      }
      try {
        const result = await current.pool.query(sql, params);
        return { data: result.rows as T[], error: null };
      } catch (error) {
        const e = error as { code?: string; message?: string };
        return { data: null, error: { code: e.code, message: e.message ?? "Database error" } };
      }
    },
  };
}

/** The public website's connection, or null until DATABASE_URL_PUBLIC is set. */
export function getPublicDb() {
  return makeDb("public");
}

/** The dashboard's connection, or null until DATABASE_URL_ADMIN is set. Server actions only. */
export function getAdminDb() {
  return makeDb("admin");
}
