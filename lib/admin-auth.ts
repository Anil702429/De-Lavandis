import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// One shared owner password, read from the server environment (ADMIN_PASSWORD in
// .env.local, or the host's environment variables). Replace with real accounts before
// real customer data goes in.
const MIN_LENGTH = 8;

/** The configured password, or null when it is missing, a placeholder, or too short. */
function adminPassword() {
  const value = process.env.ADMIN_PASSWORD ?? "";
  if (value.length < MIN_LENGTH || value.startsWith("your-")) return null;
  return value;
}

const COOKIE_NAME = "dl_admin";

// The cookie holds a hash, so the password itself never travels back to the browser.
function hash(value: string) {
  return createHash("sha256").update(`de-lavandis-admin:${value}`).digest();
}

/** Always false until ADMIN_PASSWORD is set, so a missing password can't open /admin. */
export function passwordMatches(attempt: string) {
  const password = adminPassword();
  if (!password) return false;
  return timingSafeEqual(hash(attempt), hash(password));
}

export async function startAdminSession() {
  const password = adminPassword();
  if (!password) return;
  (await cookies()).set(COOKIE_NAME, hash(password).toString("hex"), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: 60 * 60 * 12,
  });
}

export async function endAdminSession() {
  (await cookies()).set(COOKIE_NAME, "", { path: "/admin", maxAge: 0 });
}

export async function isAdmin() {
  const password = adminPassword();
  if (!password) return false;
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  return value === hash(password).toString("hex");
}
