-- De Lavandis database. Run in the Supabase SQL Editor.
--
-- Safe to re-run, and safe on a project that ran an earlier version of this file:
-- it only adds what is missing and never deletes rows. Prices, settings and staff
-- edited in /admin are kept.
--
-- Changes from the previous version (documented in README.md):
--   * services gains `category` and `sort_order`.
--   * settings gains opening hours and booking rules; the free-text `hours` column
--     is no longer used by the app but is left in place.
--   * New: staff, staff_services, staff_hours, appointments, and the functions
--     available_slots() and book_appointment().
--   * The legacy `bookings` and `loyalty_transactions` tables are left untouched,
--     with their data. The app no longer uses them, and the public may no longer
--     insert into `bookings`.

create extension if not exists btree_gist;

-- Services --------------------------------------------------------------------

create table if not exists public.services (
  id           text primary key,
  name         text not null,
  price_npr    integer not null check (price_npr >= 0),
  duration_min integer not null check (duration_min > 0)
);

alter table public.services add column if not exists description text;
alter table public.services add column if not exists active boolean not null default true;
alter table public.services add column if not exists category text;
alter table public.services add column if not exists sort_order integer not null default 100;

insert into public.services (id, name, category, sort_order, price_npr, duration_min, description) values
  ('haircut',             'Haircut',             'Hair',   10, 500,  30, 'Precision cuts for all hair types, styled to your preference.'),
  ('facial',              'Facial',              'Skin',   20, 1500, 60, 'Deep cleansing, exfoliation and hydration for a glowing complexion.'),
  ('face-waxing',         'Face Waxing',         'Skin',   30, 800,  30, 'Smooth, gentle waxing finished with soothing aftercare.'),
  ('eye-lash-extensions', 'Eye Lash Extensions', 'Lashes', 40, 700,  45, 'Natural-looking extensions, in 500 or 700 count.'),
  ('spa-body-massage',    'Spa / Body Massage',  'Spa',    50, 2000, 60, 'A relaxing full-body massage with essential oils.')
on conflict (id) do update set
  description = coalesce(public.services.description, excluded.description),
  category    = coalesce(public.services.category, excluded.category),
  sort_order  = case when public.services.sort_order = 100 then excluded.sort_order
                     else public.services.sort_order end;

-- Settings: exactly one row, id = 1 ----------------------------------------------

create table if not exists public.settings (
  id                 integer primary key default 1 check (id = 1),
  salon_name         text not null default 'De Lavandis',
  tagline            text not null default 'Your beauty, our passion.',
  phone              text not null default '981-8571406',
  accepting_bookings boolean not null default true
);

alter table public.settings add column if not exists open_time time not null default '11:00';
alter table public.settings add column if not exists close_time time not null default '20:00';
alter table public.settings add column if not exists slot_interval_min integer not null default 30;
alter table public.settings add column if not exists booking_window_days integer not null default 30;

alter table public.settings drop constraint if exists settings_hours_check;
alter table public.settings add constraint settings_hours_check check (close_time > open_time);
alter table public.settings drop constraint if exists settings_interval_check;
alter table public.settings add constraint settings_interval_check check (slot_interval_min in (15, 30, 60));
alter table public.settings drop constraint if exists settings_window_check;
alter table public.settings add constraint settings_window_check check (booking_window_days between 1 and 90);

insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Staff ----------------------------------------------------------------------------
-- Customers never choose staff: book_appointment() assigns an eligible, free person.

create table if not exists public.staff (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  role       text not null default '' check (char_length(role) <= 60),
  active     boolean not null default true,
  is_demo    boolean not null default false,
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);

-- Which services each person is trained to perform.
create table if not exists public.staff_services (
  staff_id   uuid not null references public.staff (id) on delete cascade,
  service_id text not null references public.services (id) on delete cascade,
  primary key (staff_id, service_id)
);
create index if not exists staff_services_service_idx on public.staff_services (service_id);

-- Weekly working hours. weekday: 0 = Sunday ... 6 = Saturday. No row = day off.
create table if not exists public.staff_hours (
  staff_id   uuid not null references public.staff (id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time   time not null,
  primary key (staff_id, weekday),
  check (end_time > start_time)
);

-- Appointments ---------------------------------------------------------------------

create table if not exists public.appointments (
  id             uuid primary key default gen_random_uuid(),
  reference      text not null unique,
  customer_name  text not null check (char_length(btrim(customer_name)) between 2 and 100),
  customer_phone text not null check (customer_phone ~ '^\+?[0-9][0-9 -]{6,16}$'),
  service_id     text not null references public.services (id),
  staff_id       uuid not null references public.staff (id),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  -- Price and length at the time of booking, so later price changes don't rewrite history.
  price_npr      integer not null check (price_npr >= 0),
  duration_min   integer not null check (duration_min > 0),
  status         text not null default 'confirmed'
                 check (status in ('confirmed', 'completed', 'cancelled', 'no_show')),
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  check (ends_at > starts_at),
  -- The last line of defence: one person can never hold two overlapping appointments.
  constraint appointments_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('confirmed', 'completed'))
);

create index if not exists appointments_starts_at_idx on public.appointments (starts_at);
create index if not exists appointments_service_idx on public.appointments (service_id);

-- Availability -----------------------------------------------------------------------
-- All times are the salon's local time, Asia/Kathmandu.

-- The least-busy active person who offers the service, works across the whole slot,
-- and has nothing booked that overlaps it. Internal: not callable by the public.
create or replace function public._pick_staff(p_service_id text, p_start timestamp, p_duration integer)
returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select st.id
  from staff st
  join staff_services ss on ss.staff_id = st.id and ss.service_id = p_service_id
  join staff_hours h on h.staff_id = st.id and h.weekday = extract(dow from p_start)::int
  where st.active
    and h.start_time <= p_start::time
    and h.end_time >= (p_start + make_interval(mins => p_duration))::time
    and (p_start + make_interval(mins => p_duration))::date = p_start::date
    and not exists (
      select 1 from appointments a
      where a.staff_id = st.id
        and a.status in ('confirmed', 'completed')
        and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(
          p_start at time zone 'Asia/Kathmandu',
          (p_start + make_interval(mins => p_duration)) at time zone 'Asia/Kathmandu',
          '[)')
    )
  order by
    (select count(*) from appointments d
      where d.staff_id = st.id
        and d.status in ('confirmed', 'completed')
        and (d.starts_at at time zone 'Asia/Kathmandu')::date = p_start::date),
    st.sort_order,
    st.name
  limit 1
$$;

-- Bookable start times ("HH:MM") for a service on a date. Returns no rows when the
-- salon is closed to bookings, the date is outside the booking window, or nobody is free.
create or replace function public.available_slots(p_service_id text, p_date date)
returns table (slot_time text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_duration integer;
  v_settings settings%rowtype;
  v_now timestamp := now() at time zone 'Asia/Kathmandu';
begin
  select duration_min into v_duration from services where id = p_service_id and active;
  select * into v_settings from settings where id = 1;

  if v_duration is null or v_settings.id is null or not v_settings.accepting_bookings
     or p_date < v_now::date
     or p_date > v_now::date + v_settings.booking_window_days then
    return;
  end if;

  return query
    select to_char(g.ts, 'HH24:MI')
    from generate_series(
      p_date + v_settings.open_time,
      p_date + v_settings.close_time - make_interval(mins => v_duration),
      make_interval(mins => v_settings.slot_interval_min)
    ) as g(ts)
    where g.ts > v_now
      and _pick_staff(p_service_id, g.ts, v_duration) is not null
    order by g.ts;
end;
$$;

-- Books a slot and assigns a staff member, atomically. Raises one of these messages
-- on failure, which the app turns into friendly text: invalid_details, not_accepting,
-- service_unavailable, slot_unavailable.
create or replace function public.book_appointment(
  p_service_id text,
  p_date date,
  p_time text,
  p_name text,
  p_phone text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings settings%rowtype;
  v_service services%rowtype;
  v_now timestamp := now() at time zone 'Asia/Kathmandu';
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_time time;
  v_start timestamp;
  v_end timestamp;
  v_staff uuid;
  v_reference text;
begin
  if char_length(v_name) not between 2 and 100
     or v_phone !~ '^\+?[0-9][0-9 -]{6,16}$'
     or coalesce(p_time, '') !~ '^\d{2}:\d{2}$' then
    raise exception 'invalid_details';
  end if;
  v_time := p_time::time;

  select * into v_settings from settings where id = 1;
  if v_settings.id is null or not v_settings.accepting_bookings then
    raise exception 'not_accepting';
  end if;

  select * into v_service from services where id = p_service_id and active;
  if v_service.id is null then
    raise exception 'service_unavailable';
  end if;

  v_start := p_date + v_time;
  v_end := v_start + make_interval(mins => v_service.duration_min);
  if v_start <= v_now
     or p_date > v_now::date + v_settings.booking_window_days
     or v_time < v_settings.open_time
     or v_end > p_date + v_settings.close_time
     or (extract(epoch from (v_time - v_settings.open_time))::integer / 60)
        % v_settings.slot_interval_min <> 0 then
    raise exception 'slot_unavailable';
  end if;

  -- Serialise bookings for this date, so two people can't both be given the last
  -- free specialist. The lock is released when this transaction ends.
  perform pg_advisory_xact_lock(hashtext('de_lavandis_booking'), hashtext(p_date::text));

  v_staff := _pick_staff(p_service_id, v_start, v_service.duration_min);
  if v_staff is null then
    raise exception 'slot_unavailable';
  end if;

  v_reference := 'DL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  begin
    insert into appointments (
      reference, customer_name, customer_phone, service_id, staff_id,
      starts_at, ends_at, price_npr, duration_min
    ) values (
      v_reference, v_name, v_phone, p_service_id, v_staff,
      v_start at time zone 'Asia/Kathmandu', v_end at time zone 'Asia/Kathmandu',
      v_service.price_npr, v_service.duration_min
    );
  exception when exclusion_violation or unique_violation then
    raise exception 'slot_unavailable';
  end;

  return jsonb_build_object(
    'reference', v_reference,
    'service_name', v_service.name,
    'date', p_date,
    'time', to_char(v_start, 'HH24:MI'),
    'duration_min', v_service.duration_min,
    'price_npr', v_service.price_npr
  );
end;
$$;

-- Admin helpers: each replaces a whole set in one transaction. Server-side only.
create or replace function public.admin_set_staff_services(p_staff_id uuid, p_service_ids text[])
returns void
language sql
set search_path = public, pg_temp
as $$
  delete from staff_services
  where staff_id = p_staff_id and not (service_id = any (p_service_ids));
  insert into staff_services (staff_id, service_id)
  select p_staff_id, unnest(p_service_ids)
  on conflict do nothing;
$$;

-- p_hours: [{ "weekday": 1, "start_time": "11:00", "end_time": "19:00" }, ...]
create or replace function public.admin_set_staff_hours(p_staff_id uuid, p_hours jsonb)
returns void
language sql
set search_path = public, pg_temp
as $$
  delete from staff_hours where staff_id = p_staff_id;
  insert into staff_hours (staff_id, weekday, start_time, end_time)
  select p_staff_id, x.weekday, x.start_time, x.end_time
  from jsonb_to_recordset(p_hours) as x(weekday smallint, start_time time, end_time time);
$$;

-- Access rules -------------------------------------------------------------------------
-- The public anon key may read active services and the settings row, and call the two
-- booking functions. It cannot read or write staff or appointments directly: those are
-- reachable only through /admin, which runs on the server with the service role key.

alter table public.services enable row level security;
alter table public.settings enable row level security;
alter table public.staff enable row level security;
alter table public.staff_services enable row level security;
alter table public.staff_hours enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "Public can read services" on public.services;
drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services"
  on public.services for select to anon, authenticated using (active);

drop policy if exists "Public can read settings" on public.settings;
create policy "Public can read settings"
  on public.settings for select to anon, authenticated using (true);

-- Close the old public booking path on the legacy table, if it exists. Data is kept.
do $$
begin
  if to_regclass('public.bookings') is not null then
    execute 'drop policy if exists "Public can create pending bookings" on public.bookings';
    execute 'revoke insert on public.bookings from anon, authenticated';
  end if;
end;
$$;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.services, public.settings to anon, authenticated;
grant select, insert, update on public.services to service_role;
grant select, update on public.settings to service_role;
grant select, insert, update on public.staff to service_role;
grant select, insert, delete on public.staff_services to service_role;
grant select, insert, delete on public.staff_hours to service_role;
grant select, update on public.appointments to service_role;

revoke all on function public._pick_staff(text, timestamp, integer) from public, anon, authenticated;
revoke all on function public.available_slots(text, date) from public;
revoke all on function public.book_appointment(text, date, text, text, text) from public;
revoke all on function public.admin_set_staff_services(uuid, text[]) from public, anon, authenticated;
revoke all on function public.admin_set_staff_hours(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.available_slots(text, date) to anon, authenticated, service_role;
grant execute on function public.book_appointment(text, date, text, text, text) to anon, authenticated, service_role;
grant execute on function public.admin_set_staff_services(uuid, text[]) to service_role;
grant execute on function public.admin_set_staff_hours(uuid, jsonb) to service_role;
