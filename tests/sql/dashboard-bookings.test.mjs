// Bookings made and moved by the salon in the dashboard: walk-ins and phone bookings,
// moving a booking in place, and what the public and dashboard roles can reach.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { addDays, DAY, nepalToday, nthWeekday, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin;
let phoneSeq = 0;
const nextPhone = () => `93${String(10_000_000 + ++phoneSeq)}`;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const salonBook = (ids, date, time, { phone = nextPhone(), source = "walk_in", name = "Salon Booking" } = {}) =>
  admin.query("select admin_book_appointment($1::text[], $2::date, $3::text, $4::text, $5::text, $6::text) as r", [ids, date, time, name, phone, source]).then((x) => x.rows[0].r);
const onlineBook = (ids, date, time, phone = nextPhone()) =>
  anon.query("select book_appointment_multi($1::text[], $2::date, $3::text, 'Online Booking', $4::text) as r", [ids, date, time, phone]).then((x) => x.rows[0].r);
const move = (id, date, time) => admin.query("select admin_move_appointment($1::uuid, $2::date, $3::text) as m", [id, date, time]).then((x) => x.rows[0].m);
const adminSlots = (ids, date, appt = null) => admin.query("select slot_time from admin_slots($1::text[], $2::date, $3::uuid)", [ids, date, appt]).then((x) => x.rows.map((r) => r.slot_time));
const publicSlots = (ids, date) => anon.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((x) => x.rows.map((r) => r.slot_time));
const booking = (ref) => owner.query(
  `select a.id, a.status, a.source, a.price_npr, a.duration_min, a.manage_token_hash,
          to_char(a.starts_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD HH24:MI') as starts,
          (select json_agg(json_build_object('service', i.service_id, 'staff', st.name, 'start', to_char(i.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI'), 'price', i.price_npr) order by i.position)
             from appointment_items i join staff st on st.id = i.staff_id where i.appointment_id = a.id) as items
     from appointments a where a.reference = $1`, [ref]).then((x) => x.rows[0]);

const mon0 = nthWeekday(DAY.MON, 0);
const mon1 = nthWeekday(DAY.MON, 1);
const thu0 = nthWeekday(DAY.THU, 0);
const thu1 = nthWeekday(DAY.THU, 1);
const fri0 = nthWeekday(DAY.FRI, 0);

before(async () => {
  db = await startTestDb();
  [owner, anon, admin] = await Promise.all(["owner", "anon", "admin"].map((r) => db.connect(r)));
});
after(async () => {
  await Promise.all([owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

// ---- Making bookings ------------------------------------------------------------------------
test("the salon can book while online booking is paused, past the online window, and past the per-number limit", async () => {
  const phone = nextPhone();
  for (const t of ["11:00", "12:00", "13:00"]) await onlineBook(["haircut"], mon0, t, phone);
  assert.equal((await errOf(anon, "select book_appointment_multi(array['haircut'], $1::date, '14:00', 'Fourth', $2)", [mon0, phone]))?.message, "too_many_bookings");
  const fourth = await salonBook(["haircut"], mon0, "14:00", { phone, source: "phone" });
  assert.equal((await booking(fourth.reference)).source, "phone");

  await admin.query("update settings set accepting_bookings = false where id = 1");
  try {
    assert.deepEqual(await publicSlots(["haircut"], mon1), []);
    assert.ok((await adminSlots(["haircut"], mon1)).length > 0);
    const r = await salonBook(["haircut"], mon1, "12:00");
    assert.equal((await booking(r.reference)).source, "walk_in");
  } finally {
    await admin.query("update settings set accepting_bookings = true where id = 1");
  }

  const far = addDays(nepalToday(), 120);
  assert.deepEqual(await publicSlots(["haircut"], far), []);
  const later = (await adminSlots(["haircut"], far))[0];
  assert.ok(later, "the salon can book months ahead");
  assert.ok((await salonBook(["haircut"], far, later)).reference);
  assert.deepEqual(await adminSlots(["haircut"], addDays(nepalToday(), 400)), [], "but not more than a year ahead");
});

test("salon bookings return a customer link, and record no consent (the customer didn't use the site)", async () => {
  const r = await salonBook(["facial"], thu0, "14:00");
  assert.match(r.manage_token, /^[0-9a-f]{64}$/);
  assert.equal((await anon.query("select manage_booking_get($1) as b", [r.manage_token])).rows[0].b.reference, r.reference);
  assert.equal((await owner.query("select consent_version from appointments where reference = $1", [r.reference])).rows[0].consent_version, null);
});

test("services hidden from the site can still be booked by the salon", async () => {
  await admin.query("update services set active = false where id = 'face-waxing'");
  try {
    assert.equal((await errOf(anon, "select book_appointment_multi(array['face-waxing'], $1::date, '12:00', 'Online Hidden', $2)", [thu0, nextPhone()]))?.message, "service_unavailable");
    assert.ok((await adminSlots(["face-waxing"], thu0)).length > 0);
    assert.ok((await salonBook(["face-waxing"], thu0, "12:00")).reference);
  } finally {
    await admin.query("update services set active = true where id = 'face-waxing'");
  }
});

test("a walk-in who started earlier today can be recorded", async (t) => {
  const today = nepalToday();
  const nowTime = (await owner.query("select to_char(now() at time zone 'Asia/Kathmandu', 'HH24:MI') t")).rows[0].t;
  const earlier = (await adminSlots(["haircut"], today)).filter((x) => x < nowTime);
  if (earlier.length === 0) return t.skip("no earlier opening time today at this hour");
  assert.ok(!(await publicSlots(["haircut"], today)).includes(earlier[0]), "the public can't book the past");
  assert.ok((await salonBook(["haircut"], today, earlier[0])).reference);
});

test("the salon still can't book a closed day, outside opening hours, or over someone else's booking", async () => {
  const { id } = (await admin.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $1, 'Holiday') returning id", [fri0])).rows[0];
  try {
    assert.deepEqual(await adminSlots(["haircut"], fri0), []);
    assert.equal((await errOf(admin, "select admin_book_appointment(array['haircut'], $1::date, '12:00', 'Closed', '9811110000', 'walk_in')", [fri0]))?.message, "salon_closed");
  } finally {
    await admin.query("delete from salon_closures where id = $1", [id]);
  }
  for (const time of ["07:00", "23:00", "12:07"]) {
    assert.equal((await errOf(admin, "select admin_book_appointment(array['haircut'], $1::date, $2, 'Hours', '9811110000', 'walk_in')", [fri0, time]))?.message, "slot_unavailable", time);
  }
  // Pooja is the only lash specialist.
  await onlineBook(["eye-lash-extensions"], fri0, "15:00");
  assert.equal((await errOf(admin, "select admin_book_appointment(array['eye-lash-extensions'], $1::date, '15:00', 'Overlap', '9811110000', 'phone')", [fri0]))?.message, "slot_unavailable");
});

test("only walk_in or phone are accepted as the salon's source, with a valid name and number", async () => {
  for (const [name, phone, source] of [["Ok Name", "9811110000", "online"], ["Ok Name", "9811110000", "fax"], ["X", "9811110000", "walk_in"], ["Ok Name", "12", "walk_in"]]) {
    const e = await errOf(admin, "select admin_book_appointment(array['haircut'], $1::date, '16:00', $2, $3, $4)", [thu1, name, phone, source]);
    assert.equal(e?.message, "invalid_details", `${name}/${phone}/${source}`);
  }
});

// ---- Moving bookings ------------------------------------------------------------------------
test("moving keeps the reference, the customer's link and the prices, and gives the services new times", async () => {
  const r = await onlineBook(["haircut", "facial"], mon0, "15:00");
  const before = await booking(r.reference);
  await admin.query("update services set price_npr = 999 where id = 'haircut'");
  try {
    const m = await move(before.id, thu1, "13:00");
    assert.equal(m.reference, r.reference);
    const after = await booking(r.reference);
    assert.equal(after.starts, `${thu1} 13:00`);
    assert.equal(after.status, "confirmed");
    assert.equal(after.manage_token_hash, before.manage_token_hash);
    assert.equal(after.price_npr, before.price_npr);
    assert.deepEqual(after.items.map((i) => [i.service, i.start, i.price]), [["haircut", "13:00", 500], ["facial", "13:30", 1500]]);
    const viaLink = (await anon.query("select manage_booking_get($1) as b", [r.manage_token])).rows[0].b;
    assert.equal(viaLink.date, thu1);
    assert.equal(viaLink.time, "13:00");
    // The old time is free again.
    assert.ok((await publicSlots(["haircut", "facial"], mon0)).includes("15:00"));
  } finally {
    await admin.query("update services set price_npr = 500 where id = 'haircut'");
  }
});

test("moving offers the booking's own current time, without changing anything", async () => {
  const r = await onlineBook(["eye-lash-extensions"], thu0, "16:00");
  const { id } = await booking(r.reference);
  assert.ok(!(await adminSlots(["eye-lash-extensions"], thu0)).includes("16:00"));
  assert.ok((await adminSlots([], thu0, id)).includes("16:00"));
  const after = await booking(r.reference);
  assert.equal(after.items.length, 1);
  assert.equal(after.starts, `${thu0} 16:00`);
});

test("a move to a taken time, a closed day or a finished booking changes nothing", async () => {
  await onlineBook(["eye-lash-extensions"], mon1, "17:00"); // Pooja is busy then
  const r = await onlineBook(["eye-lash-extensions"], mon1, "15:00");
  const { id } = await booking(r.reference);
  assert.equal((await errOf(admin, "select admin_move_appointment($1::uuid, $2::date, '17:00')", [id, mon1]))?.message, "slot_unavailable");
  const { id: closure } = (await admin.query("insert into salon_closures (starts_on, ends_on) values ($1, $1) returning id", [thu1])).rows[0];
  try {
    assert.equal((await errOf(admin, "select admin_move_appointment($1::uuid, $2::date, '12:00')", [id, thu1]))?.message, "salon_closed");
  } finally {
    await admin.query("delete from salon_closures where id = $1", [closure]);
  }
  const after = await booking(r.reference);
  assert.equal(after.starts, `${mon1} 15:00`);
  assert.equal(after.items.length, 1);

  await admin.query("update appointments set status = 'cancelled' where id = $1", [id]);
  assert.equal((await errOf(admin, "select admin_move_appointment($1::uuid, $2::date, '12:00')", [id, thu1]))?.message, "not_active");
  assert.equal((await errOf(admin, "select admin_move_appointment(gen_random_uuid(), $1::date, '12:00')", [thu1]))?.message, "not_found");
});

// ---- Who can do what ------------------------------------------------------------------------
test("the public role can't use the salon's booking functions or the internal helpers", async () => {
  for (const sql of [
    "select admin_book_appointment(array['haircut'], current_date + 3, '12:00', 'Sneaky', '9811110000', 'walk_in')",
    "select * from admin_slots(array['haircut'], current_date + 3)",
    "select admin_move_appointment(gen_random_uuid(), current_date + 3, '12:00')",
    "select _book(array['haircut'], current_date + 3, '12:00', 'Sneaky', '9811110000', null, 'walk_in', false)",
    "select * from _slots_for(array['haircut'], current_date + 3, now()::timestamp, false)",
  ]) {
    assert.equal((await errOf(anon, sql))?.code, "42501", sql);
  }
  for (const sql of ["select _book(array['haircut'], current_date + 3, '12:00', 'Sneaky', '9811110000', null, 'walk_in', false)",
                     "select _assign_items(gen_random_uuid(), array['haircut'], now()::timestamp)"]) {
    assert.equal((await errOf(admin, sql))?.code, "42501", sql);
  }
});
