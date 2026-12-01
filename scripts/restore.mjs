#!/usr/bin/env node
// Restores a backup into a NEW database, for checking a backup or recovering from a disaster.
// It never restores over an existing database, and refuses the live name, de_lavandis.
//
//   npm run restore -- --file backups\de_lavandis-20261201-020000.dump --into de_lavandis_restored
//
// Run it as PostgreSQL's administrator account (it creates the database), with that
// account's password in the password file or typed when asked:
//   npm run restore -- --file ... --into ... --user postgres
//
// The restored copy has the same tables, data, functions, permissions and row-level
// security as the backup. To make it live, see "Restoring" in docs/production.md.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { connection, flags, run } from "./pg-tools.mjs";

const ROLES = ["delavandis_owner", "delavandis_anon", "delavandis_admin"];

function sql(conn, db, text) {
  const r = run("psql", [...conn, "-d", db, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A", "-c", text]);
  if (r.status !== 0) throw new Error(r.stderr.trim().split("\n").slice(-2).join(" "));
  return r.stdout.trim();
}

function main() {
  const opts = flags(process.argv.slice(2), ["file", "into", "host", "port", "user"]);
  const file = opts.file && resolve(opts.file);
  const into = opts.into ?? "";
  if (!file || !existsSync(file)) throw new Error("Give the backup with --file (it must exist).");
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(into)) throw new Error("Give a new database name with --into: lower-case letters, digits and _ only.");
  if (into === "de_lavandis") throw new Error("Refusing to restore over the live database. Restore into a new name, then switch (docs/production.md).");
  const conn = connection(opts, { host: "localhost", port: 5432, user: "postgres" });

  const exists = sql(conn, "postgres", `select 1 from pg_database where datname = '${into}'`);
  if (exists) throw new Error(`A database called ${into} already exists. Nothing was changed; choose another name.`);
  const roles = sql(conn, "postgres", `select count(*) from pg_roles where rolname in (${ROLES.map((r) => `'${r}'`).join(", ")})`);
  if (Number(roles) !== ROLES.length) throw new Error("The delavandis roles don't exist on this server. Run database/local-setup.sql first.");

  sql(conn, "postgres", `create database ${into}`);
  // One transaction: if anything in the backup fails to restore, the new database is left empty.
  const restore = run("pg_restore", [...conn, "-d", into, "--exit-on-error", "--single-transaction", file]);
  if (restore.status !== 0) {
    throw new Error(`pg_restore failed, and ${into} was left empty: ${restore.stderr.trim().split("\n").slice(-3).join(" ")}`);
  }
  // Database-level rights aren't part of a backup; give the app's roles the same access as live.
  sql(conn, into, `revoke all on database ${into} from public; grant connect on database ${into} to ${ROLES.join(", ")}`);

  const summary = sql(conn, into,
    "select (select count(*) from appointments) || ' bookings, ' || (select count(*) from staff) || ' staff, ' || (select count(*) from services) || ' services, ' || (select count(*) from admin_users) || ' dashboard accounts'");
  console.log(`Restored into ${into}: ${summary}.`);
}

try {
  main();
} catch (e) {
  console.error(`Restore failed: ${e.message}`);
  process.exit(1);
}
