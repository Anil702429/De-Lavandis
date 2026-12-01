// Customer self-service through the secret link: view, cancel, move; cutoff; atomicity;
// who cancelled; and what the public role can and can't reach.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import { addDays, DAY, nepalToday, nthWeekday, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin;
let phoneSeq = 0;
const nextPhone = () => `95${String(10_000_000 + ++phoneSeq)}`;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const book = (ids, date, time, phone = nextPhone()) =>
  anon.query("select book_appointment_multi($1::text[], $2::date, $3::text, 'Self Service', $4::text) as r", [ids, date, time, phone]).then((x) => x.rows[0].r);
const get = (token) => anon.query("select manage_booking_get($1) as b", [token]).then((x) => x.rows[0].b);
const row = (ref) => owner.query("select id, status, cancelled_by, manage_token_hash from appointments where reference = $1", [ref]).then((x) => x.rows[0]);
const itemStatuses = (ref) => owner.query("select i.status from appointments a join appointment_items i on i.appointment_id = a.id where a.reference = $1", [ref]).then((x) => x.rows.map((r) => r.status));
const slots = (ids, date) => anon.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((x) => x.rows.map((r) => r.slot_time));

const mon = nthWeekday(DAY.MON, 0);
const thu = nthWeekday(DAY.THU, 0);

before(async () => {
  db = await startTestDb();
  [owner, anon, admin] = await Promise.all(["owner", "anon", "admin"].map((r) => db.connect(r)));
});
after(async () => {
  await Promise.all([owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

test("a booking returns its secret once; only a SHA-256 hash is stored", async () => {
  const r = await book(["haircut", "facial"], mon, "12:00");
  assert.match(r.manage_token, /^[0-9a-f]{64}$/);
  const stored = await row(r.reference);
  assert.equal(stored.manage_token_hash, createHash("sha256").update(r.manage_token).digest("hex"));
  assert.notEqual(stored.manage_token_hash, r.manage_token);
});

test("the link shows the booking (services, specialists, times) but never the phone number", async () => {
  const r = await book(["haircut", "facial"], mon, "14:00");
  const b = await get(r.manage_token);
  assert.equal(b.reference, r.reference);
  assert.equal(b.status, "confirmed");
  assert.equal(b.can_change, true);
  assert.deepEqual(b.service_ids, ["haircut", "facial"]);
  assert.equal(b.items.length, 2);
  assert.ok(b.items.every((i) => i.staff_name && i.start && i.end));
  assert.ok(!JSON.stringify(b).includes("customer_phone") && !JSON.stringify(b).includes(r.manage_token));
});

test("unknown, malformed or empty links find nothing", async () => {
  for (const t of ["", "abc", "0".repeat(64), "Z".repeat(64), null]) assert.equal(await get(t), null);
  for (const fn of ["manage_booking_cancel($1)", "manage_booking_reschedule($1, current_date + 3, '12:00')"]) {
    assert.equal((await errOf(anon, `select ${fn}`, ["0".repeat(64)]))?.message, "not_found");
  }
});

test("bookings made before self-service existed have no link and can't be changed by one", async () => {
  const n = (await owner.query("select count(*)::int n from appointments where is_demo and manage_token_hash is not null")).rows[0].n;
  assert.equal(n, 0);
});

test("cancelling through the link cancels every service, releases the time, and records the customer", async () => {
  const r = await book(["eye-lash-extensions"], thu, "13:00");
  assert.ok(!(await slots(["eye-lash-extensions"], thu)).includes("13:00"));
  const b = (await anon.query("select manage_booking_cancel($1) as b", [r.manage_token])).rows[0].b;
  assert.equal(b.status, "cancelled");
  assert.equal(b.cancelled_by, "customer");
  assert.equal(b.can_change, false);
  assert.deepEqual(await itemStatuses(r.reference), ["cancelled"]);
  assert.ok((await slots(["eye-lash-extensions"], thu)).includes("13:00"));
  assert.equal((await errOf(anon, "select manage_booking_cancel($1)", [r.manage_token]))?.message, "not_active");
});

test("the dashboard's cancellations are recorded as the salon's; restoring clears it", async () => {
  const r = await book(["haircut"], thu, "16:00");
  const { id } = await row(r.reference);
  await admin.query("update appointments set status = 'cancelled' where id = $1", [id]);
  assert.equal((await row(r.reference)).cancelled_by, "salon");
  await admin.query("update appointments set status = 'confirmed' where id = $1", [id]);
  assert.equal((await row(r.reference)).cancelled_by, null);
  assert.equal((await errOf(admin, "update appointments set cancelled_by = 'customer' where id = $1", [id]))?.code, "42501");
});

test("within the cutoff, the link can't change the booking (too_late)", async () => {
  const soon = addDays(nepalToday(), 2);
  const r = await book(["haircut"], soon, "12:00");
  await admin.query("update settings set change_cutoff_hours = 72 where id = 1");
  try {
    assert.equal((await get(r.manage_token)).can_change, false);
    assert.equal((await errOf(anon, "select manage_booking_cancel($1)", [r.manage_token]))?.message, "too_late");
    assert.equal((await errOf(anon, "select * from manage_booking_slots($1, $2::date)", [r.manage_token, mon]))?.message, "too_late");
    assert.equal((await row(r.reference)).status, "confirmed");
  } finally {
    await admin.query("update settings set change_cutoff_hours = 2 where id = 1");
  }
});

test("moving offers the booking's own current time, without changing anything", async () => {
  const r = await book(["eye-lash-extensions"], thu, "15:00"); // Pooja is the only lash specialist
  assert.ok(!(await slots(["eye-lash-extensions"], thu)).includes("15:00"));
  const own = (await anon.query("select slot_time from manage_booking_slots($1, $2::date)", [r.manage_token, thu])).rows.map((x) => x.slot_time);
  assert.ok(own.includes("15:00"));
  assert.equal((await row(r.reference)).status, "confirmed");
  assert.deepEqual(await itemStatuses(r.reference), ["confirmed"]);
});

test("moving: new booking, reference and link; old one cancelled by the customer; old link inactive", async () => {
  const r = await book(["haircut", "facial"], mon, "16:00");
  const moved = (await anon.query("select manage_booking_reschedule($1, $2::date, '15:00') as m", [r.manage_token, thu])).rows[0].m;
  assert.notEqual(moved.reference, r.reference);
  assert.equal(moved.replaces, r.reference);
  assert.equal(moved.time, "15:00");
  assert.match(moved.manage_token, /^[0-9a-f]{64}$/);
  assert.notEqual(moved.manage_token, r.manage_token);
  assert.deepEqual(moved.items.map((i) => i.service_name), ["Haircut", "Facial"]);
  const old = await row(r.reference);
  assert.deepEqual([old.status, old.cancelled_by], ["cancelled", "customer"]);
  assert.equal((await get(moved.manage_token)).status, "confirmed");
  assert.equal((await errOf(anon, "select manage_booking_cancel($1)", [r.manage_token]))?.message, "not_active");
});

test("a move to a taken time changes nothing: the old booking stands", async () => {
  // Pooja is the only lash specialist; earlier tests in this file keep her busy around 13:00.
  const blocker = await book(["eye-lash-extensions"], mon, "17:00");
  const r = await book(["eye-lash-extensions"], mon, "15:00");
  const before = (await owner.query("select count(*)::int n from appointments")).rows[0].n;
  const e = await errOf(anon, "select manage_booking_reschedule($1, $2::date, '17:00')", [r.manage_token, mon]);
  assert.equal(e?.message, "slot_unavailable");
  assert.equal((await row(r.reference)).status, "confirmed");
  assert.deepEqual(await itemStatuses(r.reference), ["confirmed"]);
  assert.equal((await owner.query("select count(*)::int n from appointments")).rows[0].n, before);
  assert.ok(blocker.reference);
});

test("a customer at their per-number limit can still move a booking", async () => {
  const phone = nextPhone();
  const sun = nthWeekday(DAY.SUN, 0);
  const first = await book(["haircut"], sun, "11:00", phone);
  await book(["haircut"], sun, "12:00", phone);
  await book(["haircut"], sun, "13:00", phone);
  const moved = (await anon.query("select manage_booking_reschedule($1, $2::date, '14:00') as m", [first.manage_token, sun])).rows[0].m;
  assert.equal(moved.time, "14:00");
});

test("the public role can use the link functions but not the internal helpers", async () => {
  for (const sql of ["select _token_hash('x')", "select _lock_for_change('x')", "select manage_token_hash from appointments limit 1"]) {
    assert.equal((await errOf(anon, sql))?.code, "42501", sql);
  }
});

test("consent: the version agreed to is stored, carried over when a booking moves, and must be a date", async () => {
  const r = (await anon.query(
    "select book_appointment_multi($1::text[], $2::date, '11:00', 'Consent Test', $3::text, '2026-11-30') as r",
    [["haircut"], thu, nextPhone()],
  )).rows[0].r;
  assert.equal((await owner.query("select consent_version from appointments where reference = $1", [r.reference])).rows[0].consent_version, "2026-11-30");
  const moved = (await anon.query("select manage_booking_reschedule($1, $2::date, '11:30') as m", [r.manage_token, thu])).rows[0].m;
  assert.equal((await owner.query("select consent_version from appointments where reference = $1", [moved.reference])).rows[0].consent_version, "2026-11-30");
  for (const bad of ["yes", "2026-11-30; drop table x", "x".repeat(50)]) {
    const e = await errOf(anon, "select book_appointment_multi($1::text[], $2::date, '12:30', 'Consent Test', $3::text, $4::text)", [["haircut"], thu, nextPhone(), bad]);
    assert.equal(e?.message, "invalid_details", bad);
  }
  // The older five-argument call still works (no version recorded), and isn't ambiguous.
  const old = await book(["haircut"], thu, "12:00");
  assert.equal((await owner.query("select consent_version from appointments where reference = $1", [old.reference])).rows[0].consent_version, null);
  assert.equal((await owner.query("select count(*)::int n from pg_proc where proname = 'book_appointment_multi'")).rows[0].n, 1);
});
