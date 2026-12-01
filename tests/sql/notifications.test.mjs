// Text messages: what the database queues for each booking change, and who can touch the queue.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { addDays, DAY, nepalToday, nthWeekday, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin;
let phoneSeq = 0;
const nextPhone = () => `94${String(10_000_000 + ++phoneSeq)}`;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const online = (ids, date, time) =>
  anon.query("select book_appointment_multi($1::text[], $2::date, $3::text, 'Text Guest', $4::text) as r", [ids, date, time, nextPhone()]).then((x) => x.rows[0].r);
const idOf = (ref) => owner.query("select id from appointments where reference = $1", [ref]).then((x) => x.rows[0].id);
// What's in the queue for a booking: "kind:status", oldest first.
const queue = async (ref) =>
  (await owner.query(
    `select n.kind || ':' || n.status as k from notifications n join appointments a on a.id = n.appointment_id
      where a.reference = $1 order by n.created_at, n.kind`, [ref])).rows.map((r) => r.k);

const mon = nthWeekday(DAY.MON, 0);
const thu = nthWeekday(DAY.THU, 0);
const fri = nthWeekday(DAY.FRI, 0);

before(async () => {
  db = await startTestDb();
  [owner, anon, admin] = await Promise.all(["owner", "anon", "admin"].map((r) => db.connect(r)));
});
after(async () => {
  await Promise.all([owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

test("messages are off by default: bookings queue nothing", async () => {
  const r = await online(["haircut"], mon, "11:00");
  assert.deepEqual(await queue(r.reference), []);
});

test("with messages on, a booking queues its confirmation (with the private link) and a reminder", async () => {
  await admin.query("update settings set notifications_enabled = true where id = 1");
  const r = await online(["haircut"], mon, "12:00");
  assert.deepEqual((await queue(r.reference)).sort(), ["confirmation:queued", "reminder:queued"]);
  const rows = (await owner.query(
    `select n.kind, n.link_token, n.to_phone, a.customer_phone,
            extract(epoch from (a.starts_at - n.send_after)) / 3600 as hours_before
       from notifications n join appointments a on a.id = n.appointment_id where a.reference = $1`, [r.reference])).rows;
  const confirmation = rows.find((x) => x.kind === "confirmation");
  const reminder = rows.find((x) => x.kind === "reminder");
  assert.equal(confirmation.link_token, r.manage_token);
  assert.equal(confirmation.to_phone, confirmation.customer_phone);
  assert.equal(reminder.link_token, null);
  assert.equal(Number(reminder.hours_before), 24);
});

test("a booking made inside the reminder window gets no reminder", async () => {
  const soon = addDays(nepalToday(), 1);
  const slot = (await anon.query("select slot_time from available_slots_multi(array['haircut'], $1::date)", [soon])).rows.at(-1)?.slot_time;
  if (!slot) return; // nothing free tomorrow
  await admin.query("update settings set reminder_hours = 72 where id = 1");
  try {
    const r = await online(["haircut"], soon, slot);
    assert.deepEqual(await queue(r.reference), ["confirmation:queued"]);
  } finally {
    await admin.query("update settings set reminder_hours = 24 where id = 1");
  }
});

test("the salon moving a booking: old reminder dropped, a 'moved' message and a new reminder", async () => {
  const r = await online(["haircut"], mon, "13:00");
  await admin.query("select admin_move_appointment($1::uuid, $2::date, '14:00')", [await idOf(r.reference), thu]);
  assert.deepEqual((await queue(r.reference)).sort(), ["confirmation:queued", "moved:queued", "reminder:queued", "reminder:skipped"]);
});

test("the salon cancelling: everything waiting is dropped and a cancellation is queued", async () => {
  const r = await online(["haircut"], mon, "14:00");
  await admin.query("update appointments set status = 'cancelled' where id = $1", [await idOf(r.reference)]);
  assert.deepEqual((await queue(r.reference)).sort(), ["cancelled:queued", "confirmation:skipped", "reminder:skipped"]);
  const left = (await owner.query("select count(*)::int n from notifications n join appointments a on a.id = n.appointment_id where a.reference = $1 and n.link_token is not null", [r.reference])).rows[0].n;
  assert.equal(left, 0, "the dropped confirmation's link is erased");
  // Restoring it brings the reminder back.
  await admin.query("update appointments set status = 'confirmed' where id = $1", [await idOf(r.reference)]);
  assert.ok((await queue(r.reference)).includes("reminder:queued"));
});

test("completed or no-show: the reminder is dropped", async () => {
  const r = await online(["haircut"], mon, "15:00");
  await admin.query("update appointments set status = 'completed' where id = $1", [await idOf(r.reference)]);
  assert.ok((await queue(r.reference)).includes("reminder:skipped"));
  assert.ok(!(await queue(r.reference)).includes("reminder:queued"));
});

test("a customer moving their own booking gets the new booking's confirmation, not a cancellation", async () => {
  const r = await online(["haircut"], mon, "16:00");
  const moved = (await anon.query("select manage_booking_reschedule($1, $2::date, '16:00') as m", [r.manage_token, fri])).rows[0].m;
  assert.ok(!(await queue(r.reference)).some((k) => k.startsWith("cancelled")));
  assert.deepEqual((await queue(moved.reference)).sort(), ["confirmation:queued", "reminder:queued"]);
  // A customer cancelling through their link does get a cancellation.
  await anon.query("select manage_booking_cancel($1)", [moved.manage_token]);
  assert.ok((await queue(moved.reference)).includes("cancelled:queued"));
});

test("looking at times to move to queues nothing", async () => {
  const r = await online(["haircut"], thu, "11:00");
  const before = (await owner.query("select count(*)::int n from notifications")).rows[0].n;
  await anon.query("select slot_time from manage_booking_slots($1, $2::date)", [r.manage_token, fri]);
  await admin.query("select slot_time from admin_slots(array[]::text[], $1::date, $2::uuid)", [fri, await idOf(r.reference)]);
  assert.equal((await owner.query("select count(*)::int n from notifications")).rows[0].n, before);
});

test("salon bookings get messages too; demo bookings never do", async () => {
  const r = (await admin.query("select admin_book_appointment(array['facial'], $1::date, '15:00', 'Walk In', $2, 'walk_in') as r", [thu, nextPhone()])).rows[0].r;
  assert.ok((await queue(r.reference)).includes("confirmation:queued"));
  const demo = (await owner.query("select id from appointments where is_demo and status = 'confirmed' and starts_at > now() limit 1")).rows[0];
  if (demo) {
    await admin.query("update appointments set status = 'cancelled' where id = $1", [demo.id]);
    assert.equal((await owner.query("select count(*)::int n from notifications where appointment_id = $1", [demo.id])).rows[0].n, 0);
    await admin.query("update appointments set status = 'confirmed' where id = $1", [demo.id]);
  }
});

test("the queue: hidden from the public; the dashboard can record outcomes but not add or redirect messages", async () => {
  assert.equal((await errOf(anon, "select * from notifications"))?.code, "42501");
  const { id, appointment_id } = (await owner.query("select id, appointment_id from notifications limit 1")).rows[0];
  assert.equal((await errOf(admin, "insert into notifications (appointment_id, kind, to_phone) values ($1, 'reminder', '9800000000')", [appointment_id]))?.code, "42501");
  assert.equal((await errOf(admin, "update notifications set to_phone = '9800000000' where id = $1", [id]))?.code, "42501");
  assert.equal((await errOf(admin, "delete from notifications where id = $1", [id]))?.code, "42501");
  // A sent message can't keep a link.
  assert.equal((await errOf(admin, "update notifications set status = 'sent', link_token = 'x' where id = $1", [id]))?.code, "23514");
  for (const fn of ["select _notify(gen_random_uuid(), 'reminder')", "select _notify_reminder(gen_random_uuid())"]) {
    assert.equal((await errOf(admin, fn))?.code, "42501", fn);
    assert.equal((await errOf(anon, fn))?.code, "42501", fn);
  }
});

test("turning messages off stops new ones being queued", async () => {
  await admin.query("update settings set notifications_enabled = false where id = 1");
  const r = await online(["haircut"], fri, "12:00");
  assert.deepEqual(await queue(r.reference), []);
});
