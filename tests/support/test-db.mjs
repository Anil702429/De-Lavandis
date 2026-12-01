// A disposable PostgreSQL database for tests, built exactly as README.md describes:
// local-setup.sql as an administrator, then schema.sql and seed-demo.sql as
// delavandis_owner.
//
// Locally it starts a brand-new throwaway cluster (initdb) in a temp folder on a random
// port, using the PostgreSQL binaries in PG_BIN (default: PostgreSQL 18 on Windows, or
// whatever is on PATH). It never connects to your own PostgreSQL server.
//
// In CI, set TEST_PG_SUPERUSER_URL to a server that exists only for the test run, and
// TEST_PG_DISPOSABLE=1 to confirm it may be wiped. Without that flag the URL is refused.

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(join(projectRoot, "package.json"));
export const pg = require("pg");

const sql = (name) => readFileSync(join(projectRoot, "database", name), "utf8");
const secret = () => randomBytes(12).toString("hex");

function pgBin(tool) {
  const exe = process.platform === "win32" ? `${tool}.exe` : tool;
  const dirs = [process.env.PG_BIN, process.platform === "win32" ? "C:\\Program Files\\PostgreSQL\\18\\bin" : null].filter(Boolean);
  for (const dir of dirs) if (existsSync(join(dir, exe))) return join(dir, exe);
  return exe; // fall back to PATH
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url, ms = 20000) {
  const until = Date.now() + ms;
  for (;;) {
    const c = new pg.Client({ connectionString: url });
    try {
      await c.connect();
      await c.end();
      return;
    } catch (e) {
      if (Date.now() > until) throw new Error(`test database did not start: ${e.message}`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

async function startCluster() {
  const dir = mkdtempSync(join(tmpdir(), "delavandis-test-"));
  const data = join(dir, "data");
  const superPassword = secret();
  writeFileSync(join(dir, "pw"), superPassword);
  const init = spawnSync(pgBin("initdb"), ["-D", data, "-U", "testsuper", "--auth=scram-sha-256", `--pwfile=${join(dir, "pw")}`, "-E", "UTF8", "--no-locale"], { encoding: "utf8" });
  rmSync(join(dir, "pw"));
  if (init.status !== 0) throw new Error(`initdb failed (set PG_BIN to your PostgreSQL bin folder): ${init.stderr || init.error}`);
  const port = await freePort();
  const server = spawn(pgBin("postgres"), ["-D", data, "-p", String(port), "-c", "listen_addresses=127.0.0.1", "-c", "max_connections=80"], { stdio: "ignore" });
  const superUrl = `postgresql://testsuper:${superPassword}@127.0.0.1:${port}/postgres`;
  await waitForServer(superUrl);
  return {
    superUrl,
    async stop() {
      server.kill();
      await new Promise((r) => (server.exitCode !== null ? r() : server.once("exit", r)));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function externalServer() {
  const url = process.env.TEST_PG_SUPERUSER_URL;
  if (process.env.TEST_PG_DISPOSABLE !== "1") {
    throw new Error("TEST_PG_SUPERUSER_URL is set, but TEST_PG_DISPOSABLE=1 is not: refusing to wipe a database on that server.");
  }
  return { superUrl: url, async stop() {} };
}

/**
 * Builds a fresh de_lavandis database and returns connection URLs for each role:
 * super (the test server's administrator), owner, anon (public site), admin (dashboard).
 */
export async function startTestDb({ seed = true } = {}) {
  const server = process.env.TEST_PG_SUPERUSER_URL ? externalServer() : await startCluster();
  const base = new URL(server.superUrl);
  const passwords = { owner: secret(), anon: secret(), admin: secret() };
  const roleName = { owner: "delavandis_owner", anon: "delavandis_anon", admin: "delavandis_admin" };
  const at = (user, password, db = "de_lavandis") => {
    const u = new URL(base);
    u.username = user;
    u.password = password;
    u.pathname = `/${db}`;
    return u.toString();
  };
  const urls = {
    super: at(decodeURIComponent(base.username), decodeURIComponent(base.password)),
    owner: at(roleName.owner, passwords.owner),
    anon: at(roleName.anon, passwords.anon),
    admin: at(roleName.admin, passwords.admin),
  };

  const root = new pg.Client({ connectionString: server.superUrl });
  await root.connect();
  await root.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = 'de_lavandis' and pid <> pg_backend_pid()");
  await root.query("drop database if exists de_lavandis");
  await root.query("create database de_lavandis");
  await root.end();

  const admin = new pg.Client({ connectionString: urls.super });
  await admin.connect();
  await admin.query(sql("local-setup.sql"));
  for (const who of ["owner", "anon", "admin"]) {
    await admin.query(`alter role ${roleName[who]} password '${passwords[who]}'`);
  }
  await admin.end();

  const owner = new pg.Client({ connectionString: urls.owner });
  await owner.connect();
  await owner.query(sql("schema.sql"));
  if (seed) await owner.query(sql("seed-demo.sql"));
  await owner.end();

  return {
    urls,
    /** A connected client for one role. Remember to end() it. */
    async connect(who) {
      const c = new pg.Client({ connectionString: urls[who] });
      await c.connect();
      return c;
    },
    stop: () => server.stop(),
  };
}

// ---- Shared date helpers (salon time) ----------------------------------------------
export const nepalToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
export const addDays = (d, n) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
/** The nth (0-based) date with weekday w (0 = Sunday), at least `from` days ahead (clear of demo bookings). */
export const nthWeekday = (w, n = 0, from = 9) => {
  let d = addDays(nepalToday(), from);
  while (weekday(d) !== w) d = addDays(d, 1);
  return addDays(d, 7 * n);
};
export const DAY = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
