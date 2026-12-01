// The backup and restore scripts, end to end: a backup restores into a new database with the
// same data, functions, permissions and row-level security, and nothing is ever overwritten.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DAY, nthWeekday, pg, projectRoot, startTestDb } from "../support/test-db.mjs";

let db, owner, anon;
const dir = mkdtempSync(join(tmpdir(), "delavandis-backups-"));
const RESTORED = "de_lavandis_restored";

// Connection details go to the scripts the way an operator would give them: PG* variables
// and a password, never on the command line.
const asRole = (url) => {
  const u = new URL(url);
  return { PGHOST: u.hostname, PGPORT: u.port, PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password) };
};
const script = (name, args, env) =>
  spawnSync(process.execPath, [join(projectRoot, "scripts", name), ...args], { encoding: "utf8", env: { ...process.env, ...env } });
const backup = (args = []) => script("backup.mjs", ["--dir", dir, ...args], asRole(db.urls.owner));
const restore = (args) => script("restore.mjs", args, asRole(db.urls.super));
const urlFor = (role, database) => { const u = new URL(db.urls[role]); u.pathname = `/${database}`; return u.toString(); };

before(async () => {
  db = await startTestDb();
  [owner, anon] = await Promise.all(["owner", "anon"].map((r) => db.connect(r)));
  await anon.query("select book_appointment_multi(array['haircut','facial'], $1::date, '12:00', 'Backed Up', '9800012345')", [nthWeekday(DAY.MON, 0)]);
});
after(async () => {
  await Promise.all([owner, anon].map((c) => c?.end()));
  // Drop the restored copy before the test server goes (it may be a shared CI server).
  const sup = new pg.Client({ connectionString: db.urls.super });
  await sup.connect();
  await sup.query(`drop database if exists ${RESTORED} with (force)`);
  await sup.end();
  await db?.stop();
  rmSync(dir, { recursive: true, force: true });
});

test("a backup is written, checked, and never prints the password", async () => {
  const r = backup();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Backup saved and checked: .*de_lavandis-\d{8}-\d{6}\.dump/);
  const password = asRole(db.urls.owner).PGPASSWORD;
  assert.ok(!r.stdout.includes(password) && !r.stderr.includes(password));
  assert.equal(readdirSync(dir).filter((f) => f.endsWith(".dump")).length, 1);
});

test("only the newest backups are kept, and other files in the folder are left alone", async () => {
  writeFileSync(join(dir, "notes.txt"), "keep me");
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 1100)); // names are stamped to the second
    assert.equal(backup(["--keep", "2"]).status, 0);
  }
  const files = readdirSync(dir);
  assert.equal(files.filter((f) => f.endsWith(".dump")).length, 2);
  assert.ok(files.includes("notes.txt"));
});

test("a failed backup, even in the same second as a good one, removes nothing and leaves no partial file", async () => {
  const good = backup(["--keep", "10"]);
  assert.equal(good.status, 0, good.stderr);
  const before = readdirSync(dir).sort();
  const r = script("backup.mjs", ["--dir", dir, "--keep", "10"], { ...asRole(db.urls.owner), PGPASSWORD: "wrong" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Backup failed: pg_dump failed/);
  assert.deepEqual(readdirSync(dir).sort(), before);
});

test("two backups in the same second both keep their own file", async () => {
  const before = readdirSync(dir).filter((f) => f.endsWith(".dump")).length;
  const a = backup(["--keep", "10"]);
  const b = backup(["--keep", "10"]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(readdirSync(dir).filter((f) => f.endsWith(".dump")).length, before + 2);
});

test("restoring into a new database gives the same data, permissions and row-level security", async () => {
  const file = join(dir, readdirSync(dir).filter((f) => f.endsWith(".dump")).sort().at(-1));
  const r = restore(["--file", file, "--into", RESTORED]);
  assert.equal(r.status, 0, r.stderr);
  const live = (await owner.query("select (select count(*) from appointments)::int a, (select count(*) from appointment_items)::int i, (select count(*) from staff)::int s")).rows[0];
  assert.match(r.stdout, new RegExp(`Restored into ${RESTORED}: ${live.a} bookings, ${live.s} staff`));

  const copyOwner = new pg.Client({ connectionString: urlFor("owner", RESTORED) });
  const copyAnon = new pg.Client({ connectionString: urlFor("anon", RESTORED) });
  const copyAdmin = new pg.Client({ connectionString: urlFor("admin", RESTORED) });
  await Promise.all([copyOwner, copyAnon, copyAdmin].map((c) => c.connect()));
  try {
    const copy = (await copyOwner.query("select (select count(*) from appointments)::int a, (select count(*) from appointment_items)::int i, (select count(*) from staff)::int s")).rows[0];
    assert.deepEqual(copy, live);
    assert.equal((await copyOwner.query("select count(*)::int n from appointments where customer_name = 'Backed Up'")).rows[0].n, 1);
    // The public role works as before: it can book, and can't read bookings.
    const slots = (await copyAnon.query("select count(*)::int n from available_slots_multi(array['haircut'], $1::date)", [nthWeekday(DAY.THU, 0)])).rows[0].n;
    assert.ok(slots > 0);
    await assert.rejects(copyAnon.query("select * from appointments"), { code: "42501" });
    await assert.rejects(copyAdmin.query("delete from appointments"), { code: "42501" });
    // Tables still belong to the owner role, and row-level security is still on.
    const rls = (await copyOwner.query("select count(*)::int n from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")).rows[0].n;
    assert.equal(rls, 0);
    const owners = (await copyOwner.query("select distinct pg_get_userbyid(relowner) o from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")).rows.map((x) => x.o);
    assert.deepEqual(owners, ["delavandis_owner"]);
  } finally {
    await Promise.all([copyOwner, copyAnon, copyAdmin].map((c) => c.end()));
  }
});

test("restore never overwrites: not the live database, and not an existing one", async () => {
  const file = join(dir, readdirSync(dir).filter((f) => f.endsWith(".dump"))[0]);
  const live = restore(["--file", file, "--into", "de_lavandis"]);
  assert.equal(live.status, 1);
  assert.match(live.stderr, /Refusing to restore over the live database/);
  const again = restore(["--file", file, "--into", RESTORED]);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists\. Nothing was changed/);
  const bad = restore(["--file", file, "--into", "x; drop database de_lavandis"]);
  assert.equal(bad.status, 1);
  assert.equal((await owner.query("select count(*)::int n from appointments where customer_name = 'Backed Up'")).rows[0].n, 1);
});
