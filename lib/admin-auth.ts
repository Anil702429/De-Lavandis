import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getAdminDb } from "./db";
import { dummyPasswordHash, verifyPassword } from "./password";

// Dashboard sign-in: one account per person (see database/schema.sql, admin_users).
// The cookie holds a random token; the database stores only its SHA-256 hash, so a
// leaked database row can't be turned back into a working cookie.

export type AdminRole = "owner" | "staff";
export type AdminUser = { id: string; email: string; name: string; role: AdminRole };

const COOKIE_NAME = "dl_session";
const SESSION_HOURS = 12;
const MAX_FAILED_ATTEMPTS = 5; // per account, then locked
const LOCK_MINUTES = 15;
const MAX_FAILURES_PER_ADDRESS = 20; // per IP address, within the window below
const FAILURE_WINDOW_MINUTES = 15;

export const GENERIC_SIGN_IN_ERROR = "That email and password don't match an active account.";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function clientAddress() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 64) || "local";
}

/** The signed-in person for this request, or null. Cached per request. */
export const getCurrentAdmin = cache(async (): Promise<AdminUser | null> => {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token || token.length > 128) return null;
  const db = getAdminDb();
  if (!db) return null;
  const tokenHash = hashToken(token);
  const { data } = await db.query<AdminUser & { stale: boolean }>(
    `select u.id, u.email, u.name, u.role, s.last_seen_at < now() - interval '5 minutes' as stale
       from admin_sessions s
       join admin_users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.active`,
    [tokenHash],
  );
  const row = data?.[0];
  if (!row) return null;
  if (row.stale) await db.query("update admin_sessions set last_seen_at = now() where token_hash = $1", [tokenHash]);
  return { id: row.id, email: row.email, name: row.name, role: row.role };
});

/** Whether any dashboard account exists yet (null if the database can't be reached). */
export async function anyAdminExists() {
  const db = getAdminDb();
  if (!db) return null;
  const { data } = await db.query<{ n: number }>("select count(*)::int as n from admin_users");
  return data ? data[0].n > 0 : null;
}

type SignInResult = { ok: true } | { ok: false; message: string };

export async function signIn(emailInput: string, password: string): Promise<SignInResult> {
  const db = getAdminDb();
  if (!db) return { ok: false, message: "The database isn't connected." };
  const email = emailInput.trim().toLowerCase().slice(0, 254);
  const ip = await clientAddress();

  const recent = await db.query<{ n: number }>(
    "select count(*)::int as n from admin_login_failures where ip = $1 and at > now() - make_interval(mins => $2)",
    [ip, FAILURE_WINDOW_MINUTES],
  );
  if ((recent.data?.[0].n ?? 0) >= MAX_FAILURES_PER_ADDRESS) {
    return { ok: false, message: `Too many failed sign-ins from this connection. Try again in ${FAILURE_WINDOW_MINUTES} minutes.` };
  }

  const { data } = await db.query<{ id: string; password_hash: string; active: boolean; locked: boolean }>(
    "select id, password_hash, active, coalesce(locked_until > now(), false) as locked from admin_users where email = $1",
    [email],
  );
  const user = data?.[0];
  // Always run one hash check, so unknown emails take as long as wrong passwords.
  const matches = await verifyPassword(password, user?.password_hash ?? (await dummyPasswordHash()));

  if (user?.locked) {
    return { ok: false, message: `This account is locked for ${LOCK_MINUTES} minutes after repeated failed sign-ins.` };
  }
  if (!user || !user.active || !matches) {
    await db.query("insert into admin_login_failures (ip, email) values ($1, $2)", [ip, email]);
    await db.query("delete from admin_login_failures where at < now() - interval '1 day'");
    if (user && user.active) {
      await db.query(
        `update admin_users
            set failed_attempts = failed_attempts + 1,
                locked_until = case when failed_attempts + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end
          where id = $1`,
        [user.id, MAX_FAILED_ATTEMPTS, LOCK_MINUTES],
      );
    }
    return { ok: false, message: GENERIC_SIGN_IN_ERROR };
  }

  const token = randomBytes(32).toString("base64url");
  const userAgent = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  await db.query("update admin_users set failed_attempts = 0, locked_until = null, last_login_at = now() where id = $1", [user.id]);
  await db.query("delete from admin_sessions where expires_at < now()");
  const created = await db.query(
    "insert into admin_sessions (token_hash, user_id, expires_at, user_agent) values ($1, $2, now() + make_interval(hours => $3), $4)",
    [hashToken(token), user.id, SESSION_HOURS, userAgent],
  );
  if (created.error) return { ok: false, message: "Signing in didn't work. Try again in a moment." };

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    // Browsers treat localhost as secure, so this also works for local production builds.
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: SESSION_HOURS * 60 * 60,
  });
  return { ok: true };
}

/** Ends this browser's session, in the database as well as the cookie. */
export async function signOut() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) await getAdminDb()?.query("delete from admin_sessions where token_hash = $1", [hashToken(token)]);
  store.set(COOKIE_NAME, "", { path: "/admin", maxAge: 0 });
}

/** Ends every session of one person, optionally keeping the current browser's. */
export async function endSessions(userId: string, { keepCurrent = false } = {}) {
  const token = keepCurrent ? (await cookies()).get(COOKIE_NAME)?.value : undefined;
  await getAdminDb()?.query(
    "delete from admin_sessions where user_id = $1 and ($2::text is null or token_hash <> $2)",
    [userId, token ? hashToken(token) : null],
  );
}
