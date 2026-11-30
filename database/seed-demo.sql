-- LOCAL PostgreSQL: run as delavandis_owner, connected to de_lavandis, after schema.sql.

do $$
begin
  if current_user <> 'delavandis_owner' then
    raise exception 'Run this file as delavandis_owner (running as %).', current_user;
  end if;
end;
$$;

-- One transaction: the demo bookings are replaced completely, or not at all.
begin;

-- De Lavandis DEMONSTRATION data. Run after schema.sql, only on a demo project.
--
-- Adds four sample staff members with weekly hours, and sample appointments for the
-- past week and the coming week. Every row is marked is_demo = true. Re-running
-- replaces the demo appointments with a fresh set around today's date.
--
-- To remove all demo data later:
--   delete from public.appointments where is_demo;
--   delete from public.staff where is_demo;

-- Sample staff (fictional, flagged as demo in /admin) -------------------------------

insert into public.staff (id, name, role, sort_order, is_demo) values
  ('00000000-0000-4000-8000-000000000001', 'Asmita', 'Senior stylist',       10, true),
  ('00000000-0000-4000-8000-000000000002', 'Rohan',  'Stylist',              20, true),
  ('00000000-0000-4000-8000-000000000003', 'Pooja',  'Skin & lash specialist', 30, true),
  ('00000000-0000-4000-8000-000000000004', 'Sunita', 'Spa therapist',        40, true)
on conflict (id) do nothing;

insert into public.staff_services (staff_id, service_id) values
  ('00000000-0000-4000-8000-000000000001', 'haircut'),
  ('00000000-0000-4000-8000-000000000001', 'face-waxing'),
  ('00000000-0000-4000-8000-000000000002', 'haircut'),
  ('00000000-0000-4000-8000-000000000003', 'facial'),
  ('00000000-0000-4000-8000-000000000003', 'face-waxing'),
  ('00000000-0000-4000-8000-000000000003', 'eye-lash-extensions'),
  ('00000000-0000-4000-8000-000000000004', 'spa-body-massage'),
  ('00000000-0000-4000-8000-000000000004', 'facial')
on conflict do nothing;

-- Weekly hours. Each person has one day off, so availability varies by day.
insert into public.staff_hours (staff_id, weekday, start_time, end_time)
select s.id, d.weekday, s.start_time, s.end_time
from (values
  ('00000000-0000-4000-8000-000000000001'::uuid, '11:00'::time, '19:00'::time, 6), -- off Saturday
  ('00000000-0000-4000-8000-000000000002'::uuid, '12:00'::time, '20:00'::time, 0), -- off Sunday
  ('00000000-0000-4000-8000-000000000003'::uuid, '11:00'::time, '19:00'::time, 2), -- off Tuesday
  ('00000000-0000-4000-8000-000000000004'::uuid, '13:00'::time, '20:00'::time, 3)  -- off Wednesday
) as s(id, start_time, end_time, day_off)
cross join generate_series(0, 6) as d(weekday)
where d.weekday <> s.day_off
on conflict do nothing;

-- Sample appointments around today ----------------------------------------------------

delete from public.appointments where is_demo;

with today as (
  select (now() at time zone 'Asia/Kathmandu')::date as d
),
templates (staff_id, at, service_id) as (values
  ('00000000-0000-4000-8000-000000000001'::uuid, '11:00'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000001'::uuid, '12:00'::time, 'face-waxing'),
  ('00000000-0000-4000-8000-000000000001'::uuid, '14:00'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000001'::uuid, '16:30'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000002'::uuid, '12:30'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000002'::uuid, '13:30'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000002'::uuid, '15:00'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000002'::uuid, '18:00'::time, 'haircut'),
  ('00000000-0000-4000-8000-000000000003'::uuid, '11:00'::time, 'facial'),
  ('00000000-0000-4000-8000-000000000003'::uuid, '13:00'::time, 'eye-lash-extensions'),
  ('00000000-0000-4000-8000-000000000003'::uuid, '15:00'::time, 'face-waxing'),
  ('00000000-0000-4000-8000-000000000003'::uuid, '16:00'::time, 'facial'),
  ('00000000-0000-4000-8000-000000000004'::uuid, '13:00'::time, 'spa-body-massage'),
  ('00000000-0000-4000-8000-000000000004'::uuid, '15:00'::time, 'facial'),
  ('00000000-0000-4000-8000-000000000004'::uuid, '17:30'::time, 'spa-body-massage')
),
customers (n, name, phone) as (values
  (0, 'Anjali Karki', '9800000101'), (1, 'Bikash Shrestha', '9800000102'),
  (2, 'Sabina Thapa', '9800000103'), (3, 'Nirajan Gurung', '9800000104'),
  (4, 'Pratiksha Rai', '9800000105'), (5, 'Sujan Adhikari', '9800000106'),
  (6, 'Kritika Poudel', '9800000107'), (7, 'Roshan Bhandari', '9800000108'),
  (8, 'Manisha Tamang', '9800000109'), (9, 'Aashish KC', '9800000110'),
  (10, 'Shristi Maharjan', '9800000111'), (11, 'Prabin Lama', '9800000112')
),
slots as (
  select g.day::date as day, t.staff_id, t.at, t.service_id,
         abs(hashtext(g.day::date::text || t.at::text || t.staff_id::text)) as h
  from today
  cross join generate_series(today.d - 7, today.d + 7, interval '1 day') as g(day)
  cross join templates t
)
insert into public.appointments (
  reference, customer_name, customer_phone, service_id, staff_id,
  starts_at, ends_at, price_npr, duration_min, status, is_demo
)
select
  'DM-' || upper(substr(md5(s.day::text || s.at::text || s.staff_id::text), 1, 6)),
  c.name, c.phone, s.service_id, s.staff_id,
  (s.day + s.at) at time zone 'Asia/Kathmandu',
  (s.day + s.at + make_interval(mins => sv.duration_min)) at time zone 'Asia/Kathmandu',
  sv.price_npr, sv.duration_min,
  case
    when s.day < (select d from today) then
      case when s.h % 11 = 0 then 'no_show' when s.h % 7 = 0 then 'cancelled' else 'completed' end
    else
      case when s.h % 13 = 0 then 'cancelled' else 'confirmed' end
  end,
  true
from slots s
join public.services sv on sv.id = s.service_id
join public.staff_hours h
  on h.staff_id = s.staff_id
 and h.weekday = extract(dow from s.day)::int
 and h.start_time <= s.at
 and h.end_time >= s.at + make_interval(mins => sv.duration_min)
join customers c on c.n = s.h % 12
where s.h % 3 <> 0; -- leave gaps, so most days still have free times

-- Each demo booking is a single service: record it as the booking's one item, with
-- the same specialist, times, price and length.
insert into public.appointment_items
  (appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min, status)
select a.id, 1, a.service_id, a.staff_id, a.starts_at, a.ends_at, a.price_npr, a.duration_min, a.status
from public.appointments a
where a.is_demo
  and a.service_id is not null
  and a.staff_id is not null
  and not exists (select 1 from public.appointment_items i where i.appointment_id = a.id);

commit;
