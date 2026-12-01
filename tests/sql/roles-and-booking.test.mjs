// Roles, permissions, setup safeguards and core booking rules, against real PostgreSQL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { addDays, DAY, nepalToday, nthWeekday, projectRoot, startTestDb } from "../support/test-db.mjs";

let db, sup, owner, anon, admin;
const codeOf = async (c, sql, params) => { try { await c.query(sql, params); return "ok"; } catch (e) { return e.code; } };
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
// Each test booking gets its own phone number, so the per-number limit doesn't interfere.
let phoneSeq = 0;
const nextPhone = () => `96${String(10_000_000 + ++phoneSeq)}`;
const book = (c, ids, date, time, name = "Test Customer", phone = nextPhone()) =>
  c.query("select book_appointment_multi($1::text[], $2::date, $3::text, $4::text, $5::text) as r", [ids, date, time, name, phone]).then((x) => x.rows[0].r);
const slots = (c, ids, date) => c.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((x) => x.rows.map((r) => r.slot_time));
const staffOf = (ref) => owner.query(
  "select st.name from appointments a join appointment_items i on i.appointment_id = a.id join staff st on st.id = i.staff_id where a.reference = $1 order by i.position",
  [ref]).then((x) => x.rows.map((r) => r.name));
const setupSql = () => readFileSync(join(projectRoot, "database", "local-setup.sql"), "utf8");
const schemaSql = () => readFileSync(join(projectRoot, "database", "schema.sql"), "utf8");

// Mon/Thu/Fri: every demo specialist works.
const dayA = nthWeekday(DAY.MON, 0);
const dayB = nthWeekday(DAY.THU, 0);
const dayC = nthWeekday(DAY.FRI, 0);

before(async () => {
  db = await startTestDb();
  [sup, owner, anon, admin] = await Promise.all(["super", "owner", "anon", "admin"].map((r) => db.connect(r)));
});
after(async () => {
  await Promise.all([sup, owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

// ---- Roles ---------------------------------------------------------------------------
test("project roles have no dangerous attributes or memberships", async () => {
  const roles = (await sup.query("select rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication from pg_roles where rolname like 'delavandis_%' order by 1")).rows;
  assert.deepEqual(roles.map((r) => r.rolname), ["delavandis_admin", "delavandis_anon", "delavandis_owner"]);
  for (const r of roles) assert.ok(!r.rolsuper && !r.rolbypassrls && !r.rolcreaterole && !r.rolcreatedb && !r.rolreplication, r.rolname);
  const members = await sup.query("select 1 from pg_auth_members am join pg_roles r on r.oid = am.member where r.rolname like 'delavandis_%'");
  assert.equal(members.rowCount, 0);
});

test("delavandis_owner owns every table and function", async () => {
  const notOwned = (await sup.query(`
    select c.relname as name from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and pg_get_userbyid(c.relowner) <> 'delavandis_owner'
    union all
    select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and pg_get_userbyid(p.proowner) <> 'delavandis_owner'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`)).rows;
  assert.deepEqual(notOwned, []);
});

test("app connections are the expected roles", async () => {
  assert.equal((await anon.query("select current_user u")).rows[0].u, "delavandis_anon");
  assert.equal((await admin.query("select current_user u")).rows[0].u, "delavandis_admin");
});

test("local-setup.sql refuses an existing role with dangerous rights and leaves it as found", async () => {
  await sup.query("alter role delavandis_anon bypassrls");
  const e = await errOf(sup, setupSql());
  const still = (await sup.query("select rolbypassrls from pg_roles where rolname = 'delavandis_anon'")).rows[0].rolbypassrls;
  await sup.query("alter role delavandis_anon nobypassrls");
  assert.match(e?.message ?? "", /will not use or change it/);
  assert.equal(still, true);
});

test("local-setup.sql leaves unrelated roles alone", async () => {
  await sup.query("create role other_project_role login");
  await sup.query(setupSql());
  const r = (await sup.query("select rolcanlogin, rolsuper from pg_roles where rolname = 'other_project_role'")).rows[0];
  await sup.query("drop role other_project_role");
  assert.deepEqual(r, { rolcanlogin: true, rolsuper: false });
});

test("schema.sql refuses to run as anyone but delavandis_owner, without leaving a transaction open", async () => {
  const e = await errOf(admin, schemaSql());
  assert.match(e?.message ?? "", /Run this file as delavandis_owner/);
  assert.equal(await codeOf(admin, "select 1"), "ok");
});

// ---- Public role ---------------------------------------------------------------------
test("public reads active services and the settings row", async () => {
  assert.equal((await anon.query("select id from services")).rowCount, 5);
  assert.equal((await anon.query("select salon_name from settings where id = 1")).rows[0].salon_name, "De Lavandis");
});

for (const t of ["staff", "staff_services", "staff_hours", "appointments", "appointment_items", "admin_users", "admin_sessions", "admin_login_failures"]) {
  test(`public cannot read ${t}`, async () => assert.equal(await codeOf(anon, `select * from ${t} limit 1`), "42501"));
}

test("public cannot write or call internal and dashboard functions", async () => {
  for (const sql of [
    "insert into appointments (reference) values ('X')",
    "update services set price_npr = 1",
    "update settings set accepting_bookings = false",
    "select _pick_staff('haircut', now()::timestamp, 30)",
    "select * from _selected_services(array['haircut'])",
    "select _sequence_fits(array['haircut'], array[30], now()::timestamp)",
    "select admin_set_staff_hours('00000000-0000-4000-8000-000000000001', '[]')",
    "select admin_set_staff_services('00000000-0000-4000-8000-000000000001', '{}')",
    "create table public.x (id int)",
  ]) assert.equal(await codeOf(anon, sql), "42501", sql);
});

test("hidden services are invisible and unbookable", async () => {
  await admin.query("update services set active = false where id = 'spa-body-massage'");
  try {
    assert.ok((await anon.query("select id from services")).rows.every((r) => r.id !== "spa-body-massage"));
    assert.deepEqual(await slots(anon, ["spa-body-massage"], dayA), []);
    const e = await errOf(anon, "select book_appointment('spa-body-massage', $1::date, '14:00', 'Test Customer', '9800002222')", [dayA]);
    assert.deepEqual(e, { code: "P0001", message: "service_unavailable" });
  } finally {
    await admin.query("update services set active = true where id = 'spa-body-massage'");
  }
});

// ---- Dashboard role ------------------------------------------------------------------
test("dashboard reads what it shows but cannot delete, truncate, drop or create", async () => {
  assert.equal((await admin.query("select count(*)::int n from staff")).rows[0].n, 4);
  assert.ok((await admin.query("select count(*)::int n from appointments")).rows[0].n > 0);
  for (const sql of ["delete from appointments where false", "truncate appointments", "drop table appointments", "create table public.x (id int)",
    "insert into appointments (reference) values ('X')", "update appointments set starts_at = now() where false", "update appointment_items set status = 'cancelled' where false",
    "select _pick_staff('haircut', now()::timestamp, 30)"]) {
    assert.equal(await codeOf(admin, sql), "42501", sql);
  }
});

test("dashboard manages services, staff, skills, hours and settings", async () => {
  await admin.query("insert into services (id, name, category, price_npr, duration_min) values ('test-svc', 'Test Service', 'Hair', 100, 30)");
  await admin.query("insert into staff (name, role) values ('Test Person', 'Tester')");
  const id = (await admin.query("select id from staff where name = 'Test Person'")).rows[0].id;
  await admin.query("select admin_set_staff_services($1::uuid, $2::text[])", [id, ["test-svc"]]);
  await admin.query("select admin_set_staff_hours($1::uuid, $2::jsonb)", [id, JSON.stringify([{ weekday: 1, start_time: "11:00", end_time: "12:00" }])]);
  await admin.query("update settings set tagline = 'Test tagline' where id = 1");
  await admin.query("update settings set tagline = 'Your beauty, our passion.' where id = 1");
  await owner.query("delete from staff where id = $1", [id]);
  await owner.query("delete from services where id = 'test-svc'");
});

// ---- Dashboard accounts ----------------------------------------------------------------
test("dashboard accounts: the app role can add people and sessions but cannot delete accounts", async () => {
  const fake = "scrypt$16384$8$1$c2FsdA==$aGFzaA==";
  await admin.query("insert into admin_users (name, email, role, password_hash) values ('First Owner', 'owner@example.com', 'owner', $1)", [fake]);
  await admin.query("insert into admin_users (name, email, role, password_hash) values ('A Stylist', 'staff@example.com', 'staff', $1)", [fake]);
  const owner1 = (await admin.query("select id from admin_users where email = 'owner@example.com'")).rows[0].id;
  await admin.query("insert into admin_sessions (token_hash, user_id, expires_at) values ('abc', $1, now() + interval '1 hour')", [owner1]);
  await admin.query("update admin_sessions set last_seen_at = now() where token_hash = 'abc'");
  assert.equal(await codeOf(admin, "update admin_sessions set expires_at = now() + interval '1 year'"), "42501");
  await admin.query("delete from admin_sessions where token_hash = 'abc'");
  await admin.query("insert into admin_login_failures (ip, email) values ('127.0.0.1', 'x@example.com')");
  assert.equal(await codeOf(admin, "delete from admin_users where email = 'staff@example.com'"), "42501");
});

test("dashboard accounts: emails must be lower-case and unique", async () => {
  const fake = "scrypt$16384$8$1$c2FsdA==$aGFzaA==";
  assert.equal(await codeOf(admin, "insert into admin_users (name, email, role, password_hash) values ('Shouty', 'Owner@Example.com', 'staff', $1)", [fake]), "23514");
  assert.equal(await codeOf(admin, "insert into admin_users (name, email, role, password_hash) values ('Twin', 'owner@example.com', 'staff', $1)", [fake]), "23505");
});

test("the last active owner can't be demoted or switched off; with two owners it's allowed", async () => {
  const e1 = await errOf(admin, "update admin_users set role = 'staff' where email = 'owner@example.com'");
  const e2 = await errOf(admin, "update admin_users set active = false where email = 'owner@example.com'");
  assert.equal(e1?.message, "last_owner");
  assert.equal(e2?.message, "last_owner");
  await admin.query("update admin_users set role = 'owner' where email = 'staff@example.com'");
  await admin.query("update admin_users set role = 'staff' where email = 'owner@example.com'");
  await admin.query("update admin_users set role = 'owner' where email = 'owner@example.com'");
  await admin.query("update admin_users set role = 'staff' where email = 'staff@example.com'");
});

// ---- Booking rules -------------------------------------------------------------------
test("single-service booking: confirmation, storage and least-busy assignment", async () => {
  assert.ok((await slots(anon, ["haircut"], dayA)).includes("12:00"));
  const r1 = await anon.query("select book_appointment('haircut', $1::date, '12:00', 'Test Customer', $2) as r", [dayA, nextPhone()]).then((x) => x.rows[0].r);
  assert.match(r1.reference, /^DL-[0-9A-F]{6}$/);
  assert.equal(r1.price_npr, 500);
  const r2 = await book(anon, ["haircut"], dayA, "14:00");
  const r3 = await book(anon, ["haircut"], dayA, "15:00");
  assert.deepEqual([...(await staffOf(r1.reference)), ...(await staffOf(r2.reference)), ...(await staffOf(r3.reference))], ["Asmita", "Rohan", "Asmita"]);
  assert.deepEqual(await staffOf((await book(anon, ["eye-lash-extensions"], dayA, "11:00")).reference), ["Pooja"]);
});

for (const [label, args, message] of [
  ["bad phone", ["haircut", dayA, "16:00", "Test Customer", "123"], "invalid_details"],
  ["short name", ["haircut", dayA, "16:00", "T", "9800002222"], "invalid_details"],
  ["off-interval time", ["haircut", dayA, "16:10", "Test Customer", "9800002222"], "slot_unavailable"],
  ["past date", ["haircut", addDays(nepalToday(), -1), "16:00", "Test Customer", "9800002222"], "slot_unavailable"],
  ["beyond the booking window", ["haircut", addDays(nepalToday(), 40), "16:00", "Test Customer", "9800002222"], "slot_unavailable"],
  ["after closing", ["haircut", dayA, "19:45", "Test Customer", "9800002222"], "slot_unavailable"],
]) {
  test(`refused: ${label} (${message})`, async () => {
    const e = await errOf(anon, "select book_appointment($1::text, $2::date, $3::text, $4::text, $5::text)", args);
    assert.deepEqual(e, { code: "P0001", message });
  });
}

test("paused bookings: refused and no times offered", async () => {
  await admin.query("update settings set accepting_bookings = false where id = 1");
  try {
    const e = await errOf(anon, "select book_appointment('haircut', $1::date, '16:00', 'Test Customer', '9800002222')", [dayA]);
    assert.equal(e?.message, "not_accepting");
    assert.deepEqual(await slots(anon, ["haircut"], dayA), []);
  } finally {
    await admin.query("update settings set accepting_bookings = true where id = 1");
  }
});

test("cancelling frees the slot; restoring into a taken slot is refused (23P01)", async () => {
  const first = await book(anon, ["eye-lash-extensions"], dayB, "13:00");
  assert.ok(!(await slots(anon, ["eye-lash-extensions"], dayB)).includes("13:00"));
  const id = (await admin.query("select id from appointments where reference = $1", [first.reference])).rows[0].id;
  await admin.query("update appointments set status = 'cancelled' where id = $1", [id]);
  assert.ok((await slots(anon, ["eye-lash-extensions"], dayB)).includes("13:00"));
  await book(anon, ["eye-lash-extensions"], dayB, "13:00");
  assert.equal((await errOf(admin, "update appointments set status = 'confirmed' where id = $1", [id]))?.code, "23P01");
});

test("the overlap constraint stops overlapping work even for the table owner", async () => {
  const pooja = "00000000-0000-4000-8000-000000000003";
  const e = await errOf(owner, `with b as (insert into appointments (reference, customer_name, customer_phone, starts_at, ends_at, price_npr, duration_min)
      values ('OV-TEST', 'Overlap Test', '9800002222', ($2::date + time '13:15') at time zone 'Asia/Kathmandu', ($2::date + time '14:15') at time zone 'Asia/Kathmandu', 1500, 60) returning id)
    insert into appointment_items (appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min)
    select b.id, 1, 'facial', $1, ($2::date + time '13:15') at time zone 'Asia/Kathmandu', ($2::date + time '14:15') at time zone 'Asia/Kathmandu', 1500, 60 from b`, [pooja, dayB]);
  assert.equal(e?.code, "23P01");
});

test("re-running schema.sql keeps dashboard edits", async () => {
  await admin.query("update services set price_npr = 555 where id = 'haircut'");
  await owner.query(schemaSql());
  assert.equal((await anon.query("select price_npr from services where id = 'haircut'")).rows[0].price_npr, 555);
  await admin.query("update services set price_npr = 500 where id = 'haircut'");
});

// ---- Concurrency (separate connections) ------------------------------------------------
test("a second booking for the same slot waits on the advisory lock, then is refused", async () => {
  const c1 = await db.connect("anon");
  const c2 = await db.connect("anon");
  try {
    const pid = (await c2.query("select pg_backend_pid() as p")).rows[0].p;
    await c1.query("begin");
    const held = await book(c1, ["eye-lash-extensions"], dayC, "15:00", "First Holder");
    const second = book(c2, ["eye-lash-extensions"], dayC, "15:00", "Second Waiter").then((r) => ({ r }), (e) => ({ e }));
    let waiting = null;
    for (let i = 0; i < 60 && !waiting; i++) {
      await new Promise((r) => setTimeout(r, 50));
      waiting = (await sup.query("select wait_event from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'", [pid])).rows[0] ?? null;
    }
    assert.equal(waiting?.wait_event, "advisory");
    await c1.query("commit");
    const outcome = await second;
    assert.equal(outcome.e?.message, "slot_unavailable");
    assert.equal((await admin.query("select status from appointments where reference = $1", [held.reference])).rows[0].status, "confirmed");
  } finally {
    await c1.end(); await c2.end();
  }
});

test("ten simultaneous sessions for one haircut slot: exactly two succeed, with different people", async () => {
  const conns = await Promise.all(Array.from({ length: 10 }, () => db.connect("anon")));
  try {
    const results = await Promise.all(conns.map((c, i) => book(c, ["haircut"], dayC, "16:00", `Burst Customer ${i}`).then((r) => r.reference, (e) => e.message)));
    const won = results.filter((r) => r.startsWith("DL-"));
    assert.equal(won.length, 2, JSON.stringify(results));
    assert.equal(results.filter((r) => r === "slot_unavailable").length, 8);
    const people = (await Promise.all(won.map(staffOf))).flat();
    assert.equal(new Set(people).size, 2);
  } finally {
    await Promise.all(conns.map((c) => c.end()));
  }
});

test("no specialist holds overlapping live work anywhere", async () => {
  const n = (await owner.query(`select count(*)::int n from appointment_items a join appointment_items b on a.staff_id = b.staff_id and a.id < b.id
    and a.status in ('confirmed','completed') and b.status in ('confirmed','completed')
    and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(b.starts_at, b.ends_at, '[)')`)).rows[0].n;
  assert.equal(n, 0);
});
