#!/usr/bin/env node
// Creates a dashboard account, or resets one person's password, from the command line.
//
//   npm run admin:create                         asks for name, email and password
//   npm run admin:create -- --email you@x.com --name "Your Name" --role owner
//   npm run admin:create -- --email you@x.com --reset   new password, unlocks, signs out everywhere
//
// The password is typed with hidden input and never shown or stored in shell history.
// For automation only, ADMIN_CREATE_PASSWORD may supply it instead. Uses DATABASE_URL_ADMIN
// from .env.local, like the app. Same hash format as lib/password.ts.

import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(`${root}package.json`);
const { loadEnvConfig } = require("@next/env");
const pg = require("pg");
loadEnvConfig(root, process.env.NODE_ENV !== "production", { info() {}, error() {} });

const N = 16384, R = 8, P = 1, KEY_LENGTH = 64, MIN_LENGTH = 10;

function hashPassword(password) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scryptCallback(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`)));
}

function args() {
  const out = {};
  const list = process.argv.slice(2);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === "--reset") out.reset = true;
    else if (a.startsWith("--")) out[a.slice(2)] = list[++i];
  }
  return out;
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function askPassword(email) {
  if (process.env.ADMIN_CREATE_PASSWORD) return process.env.ADMIN_CREATE_PASSWORD;
  for (;;) {
    const first = await ask("Password (hidden): ", { hidden: true });
    if (first.length < MIN_LENGTH) { console.log(`Use at least ${MIN_LENGTH} characters.`); continue; }
    if (first.trim().toLowerCase() === email) { console.log("Don't use your email address as your password."); continue; }
    const second = await ask("Same password again: ", { hidden: true });
    if (first !== second) { console.log("Those didn't match. Try again."); continue; }
    return first;
  }
}

const opts = args();
const url = process.env.DATABASE_URL_ADMIN ?? "";
if (!/^postgres(ql)?:\/\//.test(url) || url.includes("your-password")) {
  console.error("DATABASE_URL_ADMIN isn't set in .env.local. See README.md, Setup.");
  process.exit(1);
}

const email = (opts.email ?? (await ask("Email: "))).trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error("That isn't a valid email address."); process.exit(1); }

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const existing = (await client.query("select id, name, role from admin_users where email = $1", [email])).rows[0];
  if (opts.reset) {
    if (!existing) { console.error(`No account uses ${email}.`); process.exit(1); }
    const hash = await hashPassword(await askPassword(email));
    await client.query("update admin_users set password_hash = $2, password_changed_at = now(), failed_attempts = 0, locked_until = null, active = true where id = $1", [existing.id, hash]);
    await client.query("delete from admin_sessions where user_id = $1", [existing.id]);
    console.log(`Password reset for ${existing.name}. They've been signed out everywhere.`);
  } else {
    if (existing) { console.error(`${email} already has an account. Use --reset to set a new password.`); process.exit(1); }
    const role = opts.role ?? "owner";
    if (!["owner", "staff"].includes(role)) { console.error("--role must be owner or staff."); process.exit(1); }
    const name = (opts.name ?? (await ask("Name: "))).trim();
    if (name.length < 2 || name.length > 60) { console.error("Enter a name of 2 to 60 characters."); process.exit(1); }
    const hash = await hashPassword(await askPassword(email));
    await client.query("insert into admin_users (name, email, role, password_hash) values ($1, $2, $3, $4)", [name, email, role, hash]);
    console.log(`Created ${role} account for ${name} (${email}). Sign in at /admin.`);
  }
} catch (e) {
  if (e.code === "42P01") console.error("The accounts table doesn't exist yet. Re-run database/schema.sql as delavandis_owner first.");
  else console.error(`Couldn't save: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
