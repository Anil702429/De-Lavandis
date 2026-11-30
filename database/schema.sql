-- De Lavandis database for LOCAL PostgreSQL (the app's active database).
--
-- Run as delavandis_owner, connected to de_lavandis, AFTER local-setup.sql has been run
-- by the administrator. In pgAdmin, register a connection that signs in as
-- delavandis_owner, open the Query Tool on de_lavandis and run this file.
--
-- Safe to re-run, and safe on a database set up with an earlier version of this file:
-- it only adds what is missing and never deletes rows. Prices, settings, staff and
-- bookings are kept. The whole file runs as one transaction: if any statement fails,
-- nothing is changed.
--
-- Multi-service bookings (this version): a booking (appointments) now holds one or more
-- services (appointment_items), each with its own specialist and time. Upgrading copies
-- each existing booking into one item, moves the overlap rule to the items, and keeps the
-- old service_id and staff_id columns on appointments as history.
--
-- supabase/schema.sql is the earlier single-service Supabase version, kept for reference.

do $$
begin
  if current_user <> 'delavandis_owner' then
    raise exception 'Run this file as delavandis_owner (running as %), so the owner role owns every table and function.', current_user;
  end if;
  if current_database() <> 'de_lavandis' then
    raise exception 'Connect to the de_lavandis database (connected to %).', current_database();
  end if;
end;
$$;

-- Everything below runs as one transaction: if any statement fails, nothing changes.
begin;

-- Installed by local-setup.sql; repeated so a missing extension fails loudly here.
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

-- Bookings ---------------------------------------------------------------------------
-- A booking (appointments) can hold several services, performed one after another.
-- The booking row has the reference, customer, status, overall start and end, and the
-- total price and length. Each service is a row in appointment_items, with its own
-- specialist, times, and the price and length it was booked at.

create table if not exists public.appointments (
  id             uuid primary key default gen_random_uuid(),
  reference      text not null unique,
  customer_name  text not null check (char_length(btrim(customer_name)) between 2 and 100),
  customer_phone text not null check (customer_phone ~ '^\+?[0-9][0-9 -]{6,16}$'),
  -- Legacy: the single service and specialist of bookings made before multi-service
  -- support. Kept as history; new bookings leave them empty and use appointment_items.
  service_id     text references public.services (id),
  staff_id       uuid references public.staff (id),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  -- Totals for the whole booking, as charged when it was made.
  price_npr      integer not null check (price_npr >= 0),
  duration_min   integer not null check (duration_min > 0),
  status         text not null default 'confirmed'
                 check (status in ('confirmed', 'completed', 'cancelled', 'no_show')),
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Upgrade from the single-service layout. Nothing is deleted: the old columns stay.
alter table public.appointments alter column service_id drop not null;
alter table public.appointments alter column staff_id drop not null;

create index if not exists appointments_starts_at_idx on public.appointments (starts_at);
create index if not exists appointments_service_idx on public.appointments (service_id);

-- One row per service in a booking, in the order performed.
create table if not exists public.appointment_items (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  position       smallint not null check (position between 1 and 10),
  service_id     text not null references public.services (id),
  staff_id       uuid not null references public.staff (id),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  price_npr      integer not null check (price_npr >= 0),
  duration_min   integer not null check (duration_min > 0),
  -- Always the booking's status (a trigger keeps it in step), so cancelling a booking
  -- releases every specialist interval in it at once.
  status         text not null default 'confirmed'
                 check (status in ('confirmed', 'completed', 'cancelled', 'no_show')),
  unique (appointment_id, position),
  check (ends_at > starts_at),
  -- The last line of defence: one person can never hold two overlapping services.
  constraint appointment_items_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('confirmed', 'completed'))
);
create index if not exists appointment_items_appointment_idx on public.appointment_items (appointment_id);
create index if not exists appointment_items_starts_at_idx on public.appointment_items (starts_at);

-- Existing single-service bookings: each becomes one item with its stored service,
-- specialist, times, price and length. Bookings that already have items are skipped,
-- so re-running this file adds nothing.
insert into public.appointment_items
  (appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min, status)
select a.id, 1, a.service_id, a.staff_id, a.starts_at, a.ends_at, a.price_npr, a.duration_min, a.status
from public.appointments a
where a.service_id is not null
  and a.staff_id is not null
  and not exists (select 1 from public.appointment_items i where i.appointment_id = a.id);

-- The overlap rule now lives on appointment_items, per specialist and service interval.
alter table public.appointments drop constraint if exists appointments_no_overlap;

-- A booking's status applies to every service in it. Cancelling releases every
-- specialist; restoring re-checks every interval against the overlap rule, and fails
-- as a whole if any one is now taken. Runs as the owner, so the dashboard needs no
-- write access to appointment_items.
create or replace function public._appointment_status_to_items()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update appointment_items set status = new.status where appointment_id = new.id;
  return null;
end;
$$;

drop trigger if exists appointments_status_to_items on public.appointments;
create trigger appointments_status_to_items
  after update of status on public.appointments
  for each row when (old.status is distinct from new.status)
  execute function public._appointment_status_to_items();

-- Only someone trained for a service can be given it, whatever writes the row.
create or replace function public._check_item_staff()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from staff_services where staff_id = new.staff_id and service_id = new.service_id
  ) then
    raise exception 'staff_not_qualified';
  end if;
  return new;
end;
$$;

drop trigger if exists appointment_items_check_staff on public.appointment_items;
create trigger appointment_items_check_staff
  before insert on public.appointment_items
  for each row execute function public._check_item_staff();

-- Availability -----------------------------------------------------------------------
-- All times are the salon's local time, Asia/Kathmandu.

-- The least-busy active person who offers the service, works across the whole interval,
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
      select 1 from appointment_items i
      where i.staff_id = st.id
        and i.status in ('confirmed', 'completed')
        and tstzrange(i.starts_at, i.ends_at, '[)') && tstzrange(
          p_start at time zone 'Asia/Kathmandu',
          (p_start + make_interval(mins => p_duration)) at time zone 'Asia/Kathmandu',
          '[)')
    )
  order by
    (select count(*) from appointment_items d
      where d.staff_id = st.id
        and d.status in ('confirmed', 'completed')
        and (d.starts_at at time zone 'Asia/Kathmandu')::date = p_start::date),
    st.sort_order,
    st.name
  limit 1
$$;

-- The chosen services that are bookable, in the customer's order. Internal.
create or replace function public._selected_services(p_service_ids text[])
returns table (pos integer, id text, name text, price_npr integer, duration_min integer)
language sql
stable
set search_path = public, pg_temp
as $$
  select u.ord::integer, s.id, s.name, s.price_npr, s.duration_min
  from unnest(p_service_ids) with ordinality as u(id, ord)
  join services s on s.id = u.id and s.active
  order by u.ord
$$;

-- True when every service, at its exact place in the sequence starting at p_start, has
-- a qualified person free and working. The services' intervals never overlap each other,
-- so the person chosen for one cannot block another: checking each interval is exactly
-- checking the whole sequence. Internal.
create or replace function public._sequence_fits(p_service_ids text[], p_durations integer[], p_start timestamp)
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_at timestamp := p_start;
begin
  for k in 1 .. coalesce(array_length(p_service_ids, 1), 0) loop
    if _pick_staff(p_service_ids[k], v_at, p_durations[k]) is null then
      return false;
    end if;
    v_at := v_at + make_interval(mins => p_durations[k]);
  end loop;
  return true;
end;
$$;

-- Start times ("HH:MM") at which the whole sequence of services can be booked. Returns
-- no rows when the salon is closed to bookings, the date is outside the booking window,
-- the list is empty, has repeats or more than 5 services, includes a service that isn't
-- bookable, or nobody is free.
create or replace function public.available_slots_multi(p_service_ids text[], p_date date)
returns table (slot_time text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings settings%rowtype;
  v_now timestamp := now() at time zone 'Asia/Kathmandu';
  v_count integer := coalesce(array_length(p_service_ids, 1), 0);
  v_ids text[];
  v_durations integer[];
  v_total integer;
begin
  if v_count = 0 or v_count > 5
     or (select count(distinct x) from unnest(p_service_ids) as x) <> v_count then
    return;
  end if;

  select array_agg(s.id order by s.pos), array_agg(s.duration_min order by s.pos), sum(s.duration_min)
    into v_ids, v_durations, v_total
    from _selected_services(p_service_ids) s;
  select * into v_settings from settings where id = 1;

  if coalesce(array_length(v_ids, 1), 0) <> v_count
     or v_settings.id is null or not v_settings.accepting_bookings
     or p_date < v_now::date
     or p_date > v_now::date + v_settings.booking_window_days then
    return;
  end if;

  return query
    select to_char(g.ts, 'HH24:MI')
    from generate_series(
      p_date + v_settings.open_time,
      p_date + v_settings.close_time - make_interval(mins => v_total),
      make_interval(mins => v_settings.slot_interval_min)
    ) as g(ts)
    where g.ts > v_now
      and _sequence_fits(v_ids, v_durations, g.ts)
    order by g.ts;
end;
$$;

-- Single service: the same as a one-service list.
create or replace function public.available_slots(p_service_id text, p_date date)
returns table (slot_time text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select slot_time from available_slots_multi(array[p_service_id], p_date)
$$;

-- Books one or more services, one after another from p_time, and assigns a specialist
-- to each, atomically. Takes the per-date lock (every service in a booking is on one
-- date, so one lock covers them all and lock order can't deadlock), then assigns the
-- least-busy qualified, free person to each service in turn. If any service can't be
-- assigned, the whole booking is rolled back: nothing is left behind.
--
-- Raises one of these messages on failure, which the app turns into friendly text:
-- invalid_details, not_accepting, service_unavailable, slot_unavailable.
create or replace function public.book_appointment_multi(
  p_service_ids text[],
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
  v_now timestamp := now() at time zone 'Asia/Kathmandu';
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_count integer := coalesce(array_length(p_service_ids, 1), 0);
  v_found integer;
  v_total_min integer;
  v_total_price integer;
  v_time time;
  v_start timestamp;
  v_end timestamp;
  v_at timestamp;
  v_booking uuid;
  v_reference text;
  v_staff uuid;
  v_staff_name text;
  v_items jsonb := '[]'::jsonb;
  v_names text[] := '{}';
  r record;
begin
  if char_length(v_name) not between 2 and 100
     or v_phone !~ '^\+?[0-9][0-9 -]{6,16}$'
     or coalesce(p_time, '') !~ '^\d{2}:\d{2}$'
     or v_count = 0 or v_count > 5
     or (select count(distinct x) from unnest(p_service_ids) as x) <> v_count then
    raise exception 'invalid_details';
  end if;
  v_time := p_time::time;

  select * into v_settings from settings where id = 1;
  if v_settings.id is null or not v_settings.accepting_bookings then
    raise exception 'not_accepting';
  end if;

  select count(*), sum(s.duration_min), sum(s.price_npr)
    into v_found, v_total_min, v_total_price
    from _selected_services(p_service_ids) s;
  if v_found <> v_count then
    raise exception 'service_unavailable';
  end if;

  v_start := p_date + v_time;
  v_end := v_start + make_interval(mins => v_total_min);
  if v_start <= v_now
     or p_date > v_now::date + v_settings.booking_window_days
     or v_time < v_settings.open_time
     or v_end > p_date + v_settings.close_time
     or (extract(epoch from (v_time - v_settings.open_time))::integer / 60)
        % v_settings.slot_interval_min <> 0 then
    raise exception 'slot_unavailable';
  end if;

  -- Serialise bookings for this date, so two customers can't both be given the last
  -- free specialist for any interval. Released when this transaction ends.
  perform pg_advisory_xact_lock(hashtext('de_lavandis_booking'), hashtext(p_date::text));

  v_reference := 'DL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  begin
    insert into appointments (
      reference, customer_name, customer_phone, starts_at, ends_at, price_npr, duration_min
    ) values (
      v_reference, v_name, v_phone,
      v_start at time zone 'Asia/Kathmandu', v_end at time zone 'Asia/Kathmandu',
      v_total_price, v_total_min
    )
    returning id into v_booking;

    v_at := v_start;
    for r in select * from _selected_services(p_service_ids) loop
      v_staff := _pick_staff(r.id, v_at, r.duration_min);
      if v_staff is null then
        -- Aborts everything above, including the booking row and earlier services.
        raise exception 'slot_unavailable';
      end if;

      insert into appointment_items (
        appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min
      ) values (
        v_booking, r.pos, r.id, v_staff,
        v_at at time zone 'Asia/Kathmandu',
        (v_at + make_interval(mins => r.duration_min)) at time zone 'Asia/Kathmandu',
        r.price_npr, r.duration_min
      );

      select st.name into v_staff_name from staff st where st.id = v_staff;
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'service_id', r.id,
        'service_name', r.name,
        'staff_name', v_staff_name,
        'start', to_char(v_at, 'HH24:MI'),
        'end', to_char(v_at + make_interval(mins => r.duration_min), 'HH24:MI'),
        'price_npr', r.price_npr,
        'duration_min', r.duration_min
      ));
      v_names := v_names || r.name;
      v_at := v_at + make_interval(mins => r.duration_min);
    end loop;
  exception when exclusion_violation or unique_violation then
    raise exception 'slot_unavailable';
  end;

  return jsonb_build_object(
    'reference', v_reference,
    'service_name', array_to_string(v_names, ' + '),
    'date', p_date,
    'time', to_char(v_start, 'HH24:MI'),
    'end_time', to_char(v_end, 'HH24:MI'),
    'duration_min', v_total_min,
    'price_npr', v_total_price,
    'items', v_items
  );
end;
$$;

-- Single service: the same as a one-service list (kept for existing callers).
create or replace function public.book_appointment(
  p_service_id text,
  p_date date,
  p_time text,
  p_name text,
  p_phone text
)
returns jsonb
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  select book_appointment_multi(array[p_service_id], p_date, p_time, p_name, p_phone)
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
-- delavandis_owner owns everything. The public booking functions are SECURITY DEFINER,
-- so they run as the owner (a normal, non-superuser role) and can see staff and bookings
-- on the caller's behalf, without the caller being able to.
--
-- delavandis_anon (the public website) may read active services and the settings row,
-- and call the availability and booking functions. It has no privileges at all on
-- staff, staff_services, staff_hours, appointments or appointment_items.
--
-- delavandis_admin (the dashboard, server-side only) may read everything it shows and
-- change only what the dashboard changes. For bookings, that is the status column
-- alone: it cannot move, re-price, delete or insert bookings or their services.

alter table public.services enable row level security;
alter table public.settings enable row level security;
alter table public.staff enable row level security;
alter table public.staff_services enable row level security;
alter table public.staff_hours enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_items enable row level security;

-- Public
drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services"
  on public.services for select to delavandis_anon using (active);

drop policy if exists "Public can read settings" on public.settings;
create policy "Public can read settings"
  on public.settings for select to delavandis_anon using (true);

-- Dashboard: every row of the tables it manages. Privileges below limit what it can do.
do $$
declare
  t text;
begin
  foreach t in array array['services', 'settings', 'staff', 'staff_services', 'staff_hours',
                           'appointments', 'appointment_items'] loop
    execute format('drop policy if exists "Dashboard full row access" on public.%I', t);
    execute format(
      'create policy "Dashboard full row access" on public.%I for all to delavandis_admin using (true) with check (true)',
      t);
  end loop;
end;
$$;

-- Table privileges. Start from nothing, then grant exactly what each role needs.
revoke all on public.services, public.settings, public.staff, public.staff_services,
  public.staff_hours, public.appointments, public.appointment_items
  from public, delavandis_anon, delavandis_admin;

grant select on public.services, public.settings to delavandis_anon;

grant select, insert, update on public.services to delavandis_admin;
grant select, update on public.settings to delavandis_admin;
grant select, insert, update on public.staff to delavandis_admin;
grant select, insert, delete on public.staff_services to delavandis_admin;
grant select, insert, delete on public.staff_hours to delavandis_admin;
grant select on public.appointments, public.appointment_items to delavandis_admin;
grant update (status) on public.appointments to delavandis_admin;

-- Function privileges. PostgreSQL lets everyone execute new functions by default,
-- so revoke that first. Internal helpers are callable by the owner only.
revoke all on function public._pick_staff(text, timestamp, integer) from public, delavandis_anon, delavandis_admin;
revoke all on function public._selected_services(text[]) from public, delavandis_anon, delavandis_admin;
revoke all on function public._sequence_fits(text[], integer[], timestamp) from public, delavandis_anon, delavandis_admin;
revoke all on function public._appointment_status_to_items() from public, delavandis_anon, delavandis_admin;
revoke all on function public._check_item_staff() from public, delavandis_anon, delavandis_admin;
revoke all on function public.available_slots(text, date) from public;
revoke all on function public.available_slots_multi(text[], date) from public;
revoke all on function public.book_appointment(text, date, text, text, text) from public;
revoke all on function public.book_appointment_multi(text[], date, text, text, text) from public;
revoke all on function public.admin_set_staff_services(uuid, text[]) from public, delavandis_anon;
revoke all on function public.admin_set_staff_hours(uuid, jsonb) from public, delavandis_anon;

grant execute on function public.available_slots(text, date) to delavandis_anon, delavandis_admin;
grant execute on function public.available_slots_multi(text[], date) to delavandis_anon, delavandis_admin;
grant execute on function public.book_appointment(text, date, text, text, text) to delavandis_anon, delavandis_admin;
grant execute on function public.book_appointment_multi(text[], date, text, text, text) to delavandis_anon, delavandis_admin;
grant execute on function public.admin_set_staff_services(uuid, text[]) to delavandis_admin;
grant execute on function public.admin_set_staff_hours(uuid, jsonb) to delavandis_admin;

commit;
