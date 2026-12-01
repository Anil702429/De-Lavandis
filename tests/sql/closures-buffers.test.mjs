// Salon closures, staff days off and buffer time: what's offered, what can be booked,
// who can see and change them, and the upgrade from a database without them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DAY, nthWeekday, projectRoot, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin;
let phoneSeq = 0;
const nextPhone = () => `96${String(10_000_000 + ++phoneSeq)}`;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const book = (ids, date, time) =>
  anon.query("select book_appointment_multi($1::text[], $2::date, $3::text, 'Closure Test', $4::text) as r", [ids, date, time, nextPhone()]).then((x) => x.rows[0].r);
const slots = (ids, date) => anon.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((x) => x.rows.map((r) => r.slot_time));
const items = (ref) =>
  owner.query(
    `select st.name, i.service_id, to_char(i.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI') as ends,
            to_char(i.blocked_until at time zone 'Asia/Kathmandu', 'HH24:MI') as busy_until
       from appointments a join appointment_items i on i.appointment_id = a.id join staff st on st.id = i.staff_id
      where a.reference = $1 order by i.position`, [ref]).then((x) => x.rows);
const POOJA = "00000000-0000-4000-8000-000000000003";
const schemaSql = () => readFileSync(join(projectRoot, "database", "schema.sql"), "utf8");

const mon0 = nthWeekday(DAY.MON, 0);
const mon1 = nthWeekday(DAY.MON, 1);
const thu0 = nthWeekday(DAY.THU, 0);
const thu1 = nthWeekday(DAY.THU, 1);
const fri0 = nthWeekday(DAY.FRI, 0);
const fri1 = nthWeekday(DAY.FRI, 1);

before(async () => {
  db = await startTestDb();
  [owner, anon, admin] = await Promise.all(["owner", "anon", "admin"].map((r) => db.connect(r)));
});
after(async () => {
  await Promise.all([owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

// ---- Closures --------------------------------------------------------------------------
test("a closed day offers no times and can't be booked, by a new booking or a move", async () => {
  const moving = await book(["haircut"], mon0, "12:00");
  const token = moving.manage_token;
  assert.ok((await slots(["haircut"], mon1)).length > 0);
  const { id } = (await admin.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $1, 'Tihar') returning id", [mon1])).rows[0];
  try {
    assert.deepEqual(await slots(["haircut"], mon1), []);
    assert.equal((await errOf(anon, "select book_appointment_multi(array['haircut'], $1::date, '12:00', 'Closed Day', '9600000001')", [mon1]))?.message, "salon_closed");
    assert.deepEqual((await anon.query("select slot_time from manage_booking_slots($1, $2::date)", [token, mon1])).rows, []);
    assert.equal((await errOf(anon, "select manage_booking_reschedule($1, $2::date, '12:00')", [token, mon1]))?.message, "salon_closed");
    // The failed move changed nothing.
    assert.equal((await owner.query("select status from appointments where reference = $1", [moving.reference])).rows[0].status, "confirmed");
    // Other days are unaffected.
    assert.ok((await slots(["haircut"], mon0)).length > 0);
  } finally {
    await admin.query("delete from salon_closures where id = $1", [id]);
  }
  assert.ok((await slots(["haircut"], mon1)).length > 0, "reopening restores the day");
});

test("a closure covering several days closes each of them", async () => {
  const { id } = (await admin.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $2, 'Dashain') returning id", [thu0, fri0])).rows[0];
  try {
    assert.deepEqual(await slots(["haircut"], thu0), []);
    assert.deepEqual(await slots(["haircut"], fri0), []);
    assert.ok((await slots(["haircut"], fri1)).length > 0);
  } finally {
    await admin.query("delete from salon_closures where id = $1", [id]);
  }
});

test("closures: the public can read dates and reason only, and can't change them", async () => {
  await admin.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $1, 'Public holiday')", [fri1]);
  const rows = (await anon.query("select starts_on, ends_on, reason from salon_closures")).rows;
  assert.deepEqual(rows.map((r) => r.reason), ["Public holiday"]);
  for (const sql of ["select id from salon_closures", "select created_at from salon_closures",
                     "insert into salon_closures (starts_on, ends_on) values (current_date, current_date)",
                     "delete from salon_closures"]) {
    assert.equal((await errOf(anon, sql))?.code, "42501", sql);
  }
  assert.equal((await errOf(admin, "insert into salon_closures (starts_on, ends_on) values ($1::date, $1::date - 1)", [fri1]))?.code, "23514");
  await admin.query("delete from salon_closures");
});

// ---- Staff days off ----------------------------------------------------------------------
test("a specialist's day off: they aren't assigned, and their only services aren't offered", async () => {
  // Pooja is the only lash specialist. Sunita also does facials, from 13:00.
  const before = await slots(["eye-lash-extensions"], thu1);
  assert.ok(before.length > 0);
  const { id } = (await admin.query("insert into staff_time_off (staff_id, starts_on, ends_on, note) values ($1, $2, $2, 'Leave') returning id", [POOJA, thu1])).rows[0];
  try {
    assert.deepEqual(await slots(["eye-lash-extensions"], thu1), []);
    const facialTimes = await slots(["facial"], thu1);
    assert.ok(facialTimes.length > 0 && facialTimes.every((t) => t >= "13:00"), facialTimes.join());
    const r = await book(["facial"], thu1, "14:00");
    assert.equal((await items(r.reference))[0].name, "Sunita");
  } finally {
    await admin.query("delete from staff_time_off where id = $1", [id]);
  }
  assert.ok((await slots(["eye-lash-extensions"], thu1)).length > 0);
});

test("days off are private to the dashboard", async () => {
  for (const sql of ["select * from staff_time_off", "insert into staff_time_off (staff_id, starts_on, ends_on) values (gen_random_uuid(), current_date, current_date)"]) {
    assert.equal((await errOf(anon, sql))?.code, "42501", sql);
  }
  for (const sql of ["select _salon_closed(current_date)", "select _pick_staff('haircut', now()::timestamp, 30, null)"]) {
    assert.equal((await errOf(anon, sql))?.code, "42501", sql);
    assert.equal((await errOf(admin, sql))?.code, "42501", sql);
  }
});

// ---- Buffer time --------------------------------------------------------------------------
test("buffer time: the specialist stays busy after the service, and nothing can be squeezed in", async () => {
  await admin.query("update services set buffer_min = 15 where id = 'eye-lash-extensions'");
  try {
    const first = await book(["eye-lash-extensions"], fri0, "12:00"); // 12:00–12:45, busy until 13:00
    assert.deepEqual(await items(first.reference), [{ name: "Pooja", service_id: "eye-lash-extensions", ends: "12:45", busy_until: "13:00" }]);
    const offered = await slots(["eye-lash-extensions"], fri0);
    assert.ok(!offered.includes("12:30") && !offered.includes("12:45") && offered.includes("13:00"), offered.join());
    // Before it too: a lash set starting 11:15 would run its buffer into 12:00.
    assert.ok(!offered.includes("11:15") && offered.includes("11:00"), offered.join());
    assert.equal((await errOf(anon, "select book_appointment_multi(array['eye-lash-extensions'], $1::date, '12:45', 'Squeeze', '9600000002')", [fri0]))?.message, "slot_unavailable");
    // The database itself refuses an overlapping busy interval, whoever writes it.
    const e = await errOf(owner, `insert into appointment_items (appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min)
      select id, 9, 'eye-lash-extensions', $1, ($2::date + time '12:50') at time zone 'Asia/Kathmandu', ($2::date + time '12:55') at time zone 'Asia/Kathmandu', 0, 5
      from appointments where reference = $3`, [POOJA, fri0, first.reference]);
    assert.equal(e?.code, "23P01");
  } finally {
    await admin.query("update services set buffer_min = 0 where id = 'eye-lash-extensions'");
  }
});

test("buffer time: a specialist carrying straight on in the same booking skips it; times offered can all be booked", async () => {
  await admin.query("update services set buffer_min = 15 where id in ('facial', 'eye-lash-extensions')");
  try {
    // Before 13:00 only Pooja does facials, and she's the only lash specialist.
    const offered = await slots(["facial", "eye-lash-extensions"], mon1);
    assert.ok(offered.includes("12:00"), offered.join());
    const r = await book(["facial", "eye-lash-extensions"], mon1, "12:00");
    assert.deepEqual(await items(r.reference), [
      { name: "Pooja", service_id: "facial", ends: "13:00", busy_until: "13:00" },
      { name: "Pooja", service_id: "eye-lash-extensions", ends: "13:45", busy_until: "14:00" },
    ]);
    // Whatever is offered next can be booked: fill the day, re-reading the offer each time.
    let booked = 0;
    for (let i = 0; i < 12; i++) {
      const offer = await slots(["facial", "eye-lash-extensions"], mon1);
      if (offer.length === 0) break;
      const time = i % 2 ? offer.at(-1) : offer[0];
      const again = await book(["facial", "eye-lash-extensions"], mon1, time).catch((e) => e);
      assert.ok(again.reference, `${time} was offered but: ${again.message}`);
      booked++;
    }
    assert.ok(booked >= 3, String(booked));
  } finally {
    await admin.query("update services set buffer_min = 0 where id in ('facial', 'eye-lash-extensions')");
  }
});

test("buffer time is limited to 0–60 minutes", async () => {
  for (const v of [-1, 61]) {
    assert.equal((await errOf(admin, "update services set buffer_min = $1 where id = 'haircut'", [v]))?.code, "23514", String(v));
  }
});

// ---- Upgrade -----------------------------------------------------------------------------
test("upgrading a database without buffer times keeps every booking, busy until its end", async () => {
  const before = (await owner.query("select count(*)::int n from appointment_items")).rows[0].n;
  // Put the table back the way it was before this feature.
  await owner.query(`
    alter table appointment_items drop constraint appointment_items_staff_busy;
    alter table appointment_items drop constraint appointment_items_blocked_until_check;
    alter table appointment_items drop column blocked_until;
    alter table appointment_items add constraint appointment_items_no_overlap exclude using gist (
      staff_id with =, tstzrange(starts_at, ends_at, '[)') with &&) where (status in ('confirmed', 'completed'));
    alter table services drop column buffer_min;
    drop table salon_closures, staff_time_off;`);
  await owner.query(schemaSql());
  assert.equal((await owner.query("select count(*)::int n from appointment_items")).rows[0].n, before);
  assert.equal((await owner.query("select count(*)::int n from appointment_items where blocked_until <> ends_at")).rows[0].n, 0);
  assert.equal((await owner.query("select count(*)::int n from services where buffer_min <> 0")).rows[0].n, 0);
  const names = (await owner.query("select conname from pg_constraint where conrelid = 'appointment_items'::regclass and contype = 'x'")).rows.map((r) => r.conname);
  assert.deepEqual(names, ["appointment_items_staff_busy"]);
  // Running it again changes nothing.
  await owner.query(schemaSql());
  assert.equal((await owner.query("select count(*)::int n from appointment_items")).rows[0].n, before);
});
