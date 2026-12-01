#!/usr/bin/env node
// Backs up the de_lavandis database to one file, checks the file can be read back, and keeps
// only the newest few backups in the folder.
//
//   npm run backup                                  (into ./backups, keeps 14)
//   npm run backup -- --dir D:\backups --keep 30
//
// Connects as delavandis_owner (it owns every table, so the backup is complete). The
// password comes from PostgreSQL's own password file, never from this script:
//   Windows: %APPDATA%\postgresql\pgpass.conf     Linux: ~/.pgpass (chmod 600)
// with one line:   localhost:5432:de_lavandis:delavandis_owner:THE_PASSWORD
//
// Copy the backups somewhere other than this computer as well (see docs/production.md):
// a backup on the same disk doesn't survive that disk failing.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { connection, flags, run } from "./pg-tools.mjs";

const PATTERN = /^de_lavandis-\d{8}-\d{6}(-\d+)?\.dump$/;

function main() {
  const opts = flags(process.argv.slice(2), ["dir", "keep", "host", "port", "user", "db"]);
  const dir = resolve(opts.dir ?? "backups");
  const keep = Number(opts.keep ?? 14);
  if (!Number.isInteger(keep) || keep < 1 || keep > 1000) throw new Error("--keep must be a whole number from 1 to 1000");
  const db = opts.db ?? process.env.PGDATABASE ?? "de_lavandis";
  const conn = connection(opts, { host: "localhost", port: 5432, user: "delavandis_owner" });
  mkdirSync(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  // Written under a temporary name first, so a failed or unreadable dump can never replace
  // or remove an existing backup, and is never mistaken for one.
  const partial = join(dir, `.de_lavandis-${stamp}-${process.pid}.partial`);

  // Custom format: compressed, and pg_restore can restore all or part of it.
  const dump = run("pg_dump", [...conn, "-d", db, "-Fc", "--no-password", "-f", partial]);
  if (dump.status !== 0) {
    rmSync(partial, { force: true });
    throw new Error(`pg_dump failed: ${dump.stderr.trim().split("\n").slice(-3).join(" ")}`);
  }

  // A backup that can't be read is worse than none: check it lists the expected tables.
  const list = run("pg_restore", ["--list", partial]);
  const needed = ["appointments", "appointment_items", "services", "staff", "settings", "admin_users"];
  const missing = list.status === 0 ? needed.filter((t) => !new RegExp(`TABLE DATA public ${t} `).test(list.stdout)) : needed;
  if (missing.length) {
    throw new Error(`The backup file couldn't be verified (missing: ${missing.join(", ")}). It's kept at ${partial} for inspection.`);
  }

  // Checked: give it its final name, never one that's already taken.
  let file = join(dir, `de_lavandis-${stamp}.dump`);
  for (let n = 2; existsSync(file); n++) file = join(dir, `de_lavandis-${stamp}-${n}.dump`);
  renameSync(partial, file);

  // Keep the newest `keep` backups made by this script; nothing else in the folder is touched.
  const ours = readdirSync(dir)
    .filter((f) => PATTERN.test(f))
    .map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at || b.f.localeCompare(a.f))
    .map((x) => x.f);
  const removed = ours.slice(keep);
  for (const f of removed) rmSync(join(dir, f));

  const size = (statSync(file).size / 1024).toFixed(0);
  console.log(`Backup saved and checked: ${file} (${size} KB). ${Math.min(ours.length, keep)} kept${removed.length ? `, ${removed.length} older removed` : ""}.`);
}

// Optional: tell a monitoring service each backup succeeded (BACKUP_PING_URL), so it can
// alert you when they stop. Only ever called after a checked backup.
async function ping() {
  const url = process.env.BACKUP_PING_URL;
  if (!url) return;
  try {
    const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) console.error(`The backup worked, but the monitoring ping was refused (${res.status}).`);
  } catch {
    console.error("The backup worked, but the monitoring ping couldn't be sent.");
  }
}

try {
  main();
  await ping();
} catch (e) {
  console.error(`Backup failed: ${e.message}`);
  process.exit(1);
}
