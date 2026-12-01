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
-- Minutes the specialist stays busy after this service (cleaning up, resetting the room).
alter table public.services add column if not exists buffer_min integer not null default 0;
alter table public.services drop constraint if exists services_buffer_min_check;
alter table public.services add constraint services_buffer_min_check check (buffer_min between 0 and 60);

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
-- Spam protection: how many upcoming bookings one phone number may hold.
alter table public.settings add column if not exists max_upcoming_per_phone integer not null default 3;
-- Customers may cancel or move their own booking until this many hours before it starts.
alter table public.settings add column if not exists change_cutoff_hours integer not null default 2;
-- Text messages to customers. Off until an owner turns them on (after connecting a provider).
alter table public.settings add column if not exists notifications_enabled boolean not null default false;
-- Reminders go this many hours before the appointment.
alter table public.settings add column if not exists reminder_hours integer not null default 24;

alter table public.settings drop constraint if exists settings_hours_check;
alter table public.settings add constraint settings_hours_check check (close_time > open_time);
alter table public.settings drop constraint if exists settings_interval_check;
alter table public.settings add constraint settings_interval_check check (slot_interval_min in (15, 30, 60));
alter table public.settings drop constraint if exists settings_window_check;
alter table public.settings add constraint settings_window_check check (booking_window_days between 1 and 90);
alter table public.settings drop constraint if exists settings_max_per_phone_check;
alter table public.settings add constraint settings_max_per_phone_check check (max_upcoming_per_phone between 1 and 20);
alter table public.settings drop constraint if exists settings_change_cutoff_check;
alter table public.settings add constraint settings_change_cutoff_check check (change_cutoff_hours between 0 and 72);
alter table public.settings drop constraint if exists settings_reminder_hours_check;
alter table public.settings add constraint settings_reminder_hours_check check (reminder_hours between 1 and 72);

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

-- Whole days the salon is closed (festivals, holidays). Nothing can be booked on them.
-- Public: the booking calendar shows them, with the reason.
create table if not exists public.salon_closures (
  id         uuid primary key default gen_random_uuid(),
  starts_on  date not null,
  ends_on    date not null,
  reason     text not null default '' check (char_length(reason) <= 80),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists salon_closures_ends_on_idx on public.salon_closures (ends_on);

-- Whole days a person is away (leave, training). They're not assigned work on them.
-- Private to the dashboard.
create table if not exists public.staff_time_off (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references public.staff (id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  note       text not null default '' check (char_length(note) <= 80),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists staff_time_off_staff_idx on public.staff_time_off (staff_id, ends_on);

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

-- Self-service: the customer's secret link is stored only as a SHA-256 hash. Bookings made
-- before this existed have none, and can only be changed by the salon.
alter table public.appointments add column if not exists manage_token_hash text;
create unique index if not exists appointments_manage_token_idx
  on public.appointments (manage_token_hash) where manage_token_hash is not null;
-- Who cancelled: the customer (through their link) or the salon (in the dashboard).
alter table public.appointments add column if not exists cancelled_by text;
alter table public.appointments drop constraint if exists appointments_cancelled_by_check;
alter table public.appointments add constraint appointments_cancelled_by_check
  check (cancelled_by is null or (cancelled_by in ('customer', 'salon') and status = 'cancelled'));
create index if not exists appointments_service_idx on public.appointments (service_id);
-- How the booking was made: online by the customer, or by the salon for a walk-in or a
-- phone call. Bookings from before this was recorded count as online.
alter table public.appointments add column if not exists source text not null default 'online';
alter table public.appointments drop constraint if exists appointments_source_check;
alter table public.appointments add constraint appointments_source_check
  check (source in ('online', 'walk_in', 'phone'));
-- Which version of the terms and privacy policy the customer agreed to when booking online.
-- Empty for bookings made before consent was asked for, and for ones the salon enters.
alter table public.appointments add column if not exists consent_version text;
alter table public.appointments drop constraint if exists appointments_consent_version_check;
alter table public.appointments add constraint appointments_consent_version_check
  check (consent_version is null or consent_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');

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
  -- The specialist is busy until here: the end plus the service's buffer time.
  blocked_until  timestamptz not null,
  -- Always the booking's status (a trigger keeps it in step), so cancelling a booking
  -- releases every specialist interval in it at once.
  status         text not null default 'confirmed'
                 check (status in ('confirmed', 'completed', 'cancelled', 'no_show')),
  unique (appointment_id, position),
  check (ends_at > starts_at),
  constraint appointment_items_blocked_until_check check (blocked_until >= ends_at),
  -- The last line of defence: one person can never hold two overlapping services,
  -- counting each one's buffer time.
  constraint appointment_items_staff_busy exclude using gist (
    staff_id with =,
    tstzrange(starts_at, blocked_until, '[)') with &&
  ) where (status in ('confirmed', 'completed'))
);
create index if not exists appointment_items_appointment_idx on public.appointment_items (appointment_id);

-- Upgrade: buffer time. Existing services had none, so each existing item is busy until
-- its end, exactly as before. The overlap rule then moves to the busy-until interval;
-- for existing rows that's the same interval, so nothing can fail to validate.
alter table public.appointment_items add column if not exists blocked_until timestamptz;
update public.appointment_items set blocked_until = ends_at where blocked_until is null;
alter table public.appointment_items alter column blocked_until set not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'appointment_items_blocked_until_check') then
    alter table public.appointment_items
      add constraint appointment_items_blocked_until_check check (blocked_until >= ends_at);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'appointment_items_staff_busy') then
    alter table public.appointment_items add constraint appointment_items_staff_busy exclude using gist (
      staff_id with =,
      tstzrange(starts_at, blocked_until, '[)') with &&
    ) where (status in ('confirmed', 'completed'));
  end if;
end;
$$;
alter table public.appointment_items drop constraint if exists appointment_items_no_overlap;
create index if not exists appointment_items_starts_at_idx on public.appointment_items (starts_at);

-- Existing single-service bookings: each becomes one item with its stored service,
-- specialist, times, price and length. Bookings that already have items are skipped,
-- so re-running this file adds nothing.
insert into public.appointment_items
  (appointment_id, position, service_id, staff_id, starts_at, ends_at, blocked_until, price_npr, duration_min, status)
select a.id, 1, a.service_id, a.staff_id, a.starts_at, a.ends_at, a.ends_at, a.price_npr, a.duration_min, a.status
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

-- Records who cancelled. The customer's own cancellation sets 'customer' explicitly; any
-- other cancellation (the dashboard) is the salon's. Restoring clears it.
create or replace function public._record_cancelled_by()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status = 'cancelled' then
    new.cancelled_by := coalesce(new.cancelled_by, 'salon');
  else
    new.cancelled_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_record_cancelled_by on public.appointments;
create trigger appointments_record_cancelled_by
  before update of status on public.appointments
  for each row when (old.status is distinct from new.status)
  execute function public._record_cancelled_by();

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

-- An item inserted without a busy-until time (the demo seed, older scripts) is busy
-- until its end: no buffer.
create or replace function public._item_blocked_until_default()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.blocked_until := coalesce(new.blocked_until, new.ends_at);
  return new;
end;
$$;

drop trigger if exists appointment_items_blocked_until_default on public.appointment_items;
create trigger appointment_items_blocked_until_default
  before insert on public.appointment_items
  for each row execute function public._item_blocked_until_default();

drop trigger if exists appointment_items_check_staff on public.appointment_items;
create trigger appointment_items_check_staff
  before insert on public.appointment_items
  for each row execute function public._check_item_staff();

-- Availability -----------------------------------------------------------------------
-- All times are the salon's local time, Asia/Kathmandu.

-- True when the salon is closed all day on p_date. Internal.
create or replace function public._salon_closed(p_date date)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (select 1 from salon_closures c where p_date between c.starts_on and c.ends_on)
$$;

-- The least-busy active person who offers the service, works across the whole interval,
-- isn't away that day, and is free for the service plus its buffer time (and isn't still
-- in an earlier service's buffer). Internal: not callable by the public.
--
-- p_booking: while a booking is being made, its own earlier services don't count. Its
-- services never overlap each other; a specialist who does two of them in one booking
-- skips the buffer between them (book_appointment_multi trims it), so the times offered
-- (checked before anything is saved) are exactly the times that can be booked.
drop function if exists public._pick_staff(text, timestamp, integer);
create or replace function public._pick_staff(p_service_id text, p_start timestamp, p_duration integer, p_booking uuid default null)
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
      select 1 from staff_time_off o
      where o.staff_id = st.id and p_start::date between o.starts_on and o.ends_on
    )
    and not exists (
      select 1 from appointment_items i
      where i.staff_id = st.id
        and i.status in ('confirmed', 'completed')
        and i.appointment_id is distinct from p_booking
        and tstzrange(i.starts_at, i.blocked_until, '[)') && tstzrange(
          p_start at time zone 'Asia/Kathmandu',
          (p_start + make_interval(mins => p_duration
             + coalesce((select sv.buffer_min from services sv where sv.id = p_service_id), 0))) at time zone 'Asia/Kathmandu',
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

-- A phone number reduced to its last 10 digits, so "981-857 1406" and "+977 9818571406"
-- count as the same number. Internal.
create or replace function public._phone_key(p_phone text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10)
$$;

-- SHA-256 of a self-service token, as stored. Internal.
create or replace function public._token_hash(p_token text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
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

-- Start times ("HH:MM") on p_date, after p_after, at which the whole sequence can be
-- booked: within opening hours, on the slot grid, not on a closed day, with someone free
-- for every service. p_active_only: only services bookable online (the public site);
-- the salon can also book services hidden from the site. Internal.
create or replace function public._slots_for(p_service_ids text[], p_date date, p_after timestamp, p_active_only boolean)
returns setof text
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_settings settings%rowtype;
  v_count integer := coalesce(array_length(p_service_ids, 1), 0);
  v_ids text[];
  v_durations integer[];
  v_total integer;
begin
  if v_count = 0 or v_count > 5
     or (select count(distinct x) from unnest(p_service_ids) as x) <> v_count
     or p_date is null or _salon_closed(p_date) then
    return;
  end if;

  select array_agg(sv.id order by u.ord), array_agg(sv.duration_min order by u.ord), sum(sv.duration_min)
    into v_ids, v_durations, v_total
    from unnest(p_service_ids) with ordinality as u(id, ord)
    join services sv on sv.id = u.id and (sv.active or not p_active_only);
  select * into v_settings from settings where id = 1;
  if coalesce(array_length(v_ids, 1), 0) <> v_count or v_settings.id is null then
    return;
  end if;

  return query
    select to_char(g.ts, 'HH24:MI')
    from generate_series(
      p_date + v_settings.open_time,
      p_date + v_settings.close_time - make_interval(mins => v_total),
      make_interval(mins => v_settings.slot_interval_min)
    ) as g(ts)
    where g.ts > p_after
      and _sequence_fits(v_ids, v_durations, g.ts)
    order by g.ts;
end;
$$;

-- Start times ("HH:MM") at which the whole sequence of services can be booked online.
-- Returns no rows when the salon is closed to bookings, the date is outside the booking
-- window or closed, the list is empty, has repeats or more than 5 services, includes a
-- service that isn't bookable, or nobody is free.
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
begin
  select * into v_settings from settings where id = 1;
  if v_settings.id is null or not v_settings.accepting_bookings
     or p_date < v_now::date
     or p_date > v_now::date + v_settings.booking_window_days then
    return;
  end if;
  return query select * from _slots_for(p_service_ids, p_date, v_now, true);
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

-- Gives each service in p_service_ids (in order, one after another from p_start) to the
-- least-busy qualified, free specialist, and inserts it as an item of p_booking. Raises
-- slot_unavailable if any can't be assigned; the caller's transaction then undoes
-- everything. p_prices: keep these prices by position (a moved booking keeps what it was
-- booked at); otherwise today's prices. Returns the items, for the confirmation. Internal.
create or replace function public._assign_items(p_booking uuid, p_service_ids text[], p_start timestamp, p_prices integer[] default null)
returns jsonb
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_at timestamp := p_start;
  v_staff uuid;
  v_staff_name text;
  v_price integer;
  v_items jsonb := '[]'::jsonb;
  r record;
begin
  for r in
    select u.ord::integer as pos, sv.id, sv.name, sv.price_npr, sv.duration_min, sv.buffer_min
      from unnest(p_service_ids) with ordinality as u(id, ord)
      join services sv on sv.id = u.id
     order by u.ord
  loop
    v_staff := _pick_staff(r.id, v_at, r.duration_min, p_booking);
    if v_staff is null then
      raise exception 'slot_unavailable';
    end if;

    -- The same specialist carrying straight on with this customer skips the buffer
    -- after their earlier service in this booking.
    update appointment_items
       set blocked_until = greatest(ends_at, least(blocked_until, v_at at time zone 'Asia/Kathmandu'))
     where appointment_id = p_booking and staff_id = v_staff;

    v_price := coalesce(p_prices[r.pos], r.price_npr);
    insert into appointment_items (
      appointment_id, position, service_id, staff_id, starts_at, ends_at, blocked_until, price_npr, duration_min
    ) values (
      p_booking, r.pos, r.id, v_staff,
      v_at at time zone 'Asia/Kathmandu',
      (v_at + make_interval(mins => r.duration_min)) at time zone 'Asia/Kathmandu',
      (v_at + make_interval(mins => r.duration_min + r.buffer_min)) at time zone 'Asia/Kathmandu',
      v_price, r.duration_min
    );

    select st.name into v_staff_name from staff st where st.id = v_staff;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'service_id', r.id,
      'service_name', r.name,
      'staff_name', v_staff_name,
      'start', to_char(v_at, 'HH24:MI'),
      'end', to_char(v_at + make_interval(mins => r.duration_min), 'HH24:MI'),
      'price_npr', v_price,
      'duration_min', r.duration_min
    ));
    v_at := v_at + make_interval(mins => r.duration_min);
  end loop;
  return v_items;
end;
$$;

-- True when p_time on p_date is on the slot grid and the whole length fits within
-- opening hours. Internal.
create or replace function public._fits_hours(p_date date, p_time time, p_total_min integer)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_time >= st.open_time
     and p_date + p_time + make_interval(mins => p_total_min) <= p_date + st.close_time
     and (extract(epoch from (p_time - st.open_time))::integer / 60) % st.slot_interval_min = 0
  from settings st where st.id = 1
$$;

-- Makes a booking: checks, locks, inserts the booking and assigns every service, in one
-- transaction. p_public: an online booking by the customer, which must follow the online
-- rules (bookings open, within the window, in the future, services bookable online, the
-- per-number limit). The salon's own bookings skip those, but never closed days, opening
-- hours, specialists' hours, days off, buffers or overlaps. Internal: callers are
-- book_appointment_multi (online) and admin_book_appointment (the dashboard).
--
-- Raises one of these messages on failure, which the app turns into friendly text:
-- invalid_details, not_accepting, salon_closed, service_unavailable, slot_unavailable,
-- too_many_bookings.
create or replace function public._book(
  p_service_ids text[],
  p_date date,
  p_time text,
  p_name text,
  p_phone text,
  p_consent_version text,
  p_source text,
  p_public boolean
)
returns jsonb
language plpgsql
volatile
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
  v_booking uuid;
  v_reference text;
  v_items jsonb;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if char_length(v_name) not between 2 and 100
     or v_phone !~ '^\+?[0-9][0-9 -]{6,16}$'
     or coalesce(p_time, '') !~ '^\d{2}:\d{2}$'
     or p_date is null
     or v_count = 0 or v_count > 5
     or (select count(distinct x) from unnest(p_service_ids) as x) <> v_count
     or coalesce(btrim(p_consent_version), '') !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$'
     or p_source not in ('online', 'walk_in', 'phone') then
    raise exception 'invalid_details';
  end if;
  v_time := p_time::time;

  select * into v_settings from settings where id = 1;
  if v_settings.id is null or (p_public and not v_settings.accepting_bookings) then
    raise exception 'not_accepting';
  end if;
  if _salon_closed(p_date) then
    raise exception 'salon_closed';
  end if;

  select count(*), sum(sv.duration_min), sum(sv.price_npr)
    into v_found, v_total_min, v_total_price
    from unnest(p_service_ids) as u(id)
    join services sv on sv.id = u.id and (sv.active or not p_public);
  if v_found <> v_count then
    raise exception 'service_unavailable';
  end if;

  v_start := p_date + v_time;
  v_end := v_start + make_interval(mins => v_total_min);
  if not _fits_hours(p_date, v_time, v_total_min)
     or (p_public and (v_start <= v_now or p_date > v_now::date + v_settings.booking_window_days))
     -- The salon may record a walk-in that started earlier today, and book up to a year ahead.
     or (not p_public and (p_date < v_now::date or p_date > v_now::date + 366)) then
    raise exception 'slot_unavailable';
  end if;

  -- Spam protection for online bookings: one phone number may hold only so many upcoming
  -- bookings. The per-number lock stops simultaneous requests from slipping past the
  -- count. Locks are always taken in this order (number, then date), so two bookings
  -- can't deadlock.
  if p_public then
    perform pg_advisory_xact_lock(hashtext('de_lavandis_phone'), hashtext(_phone_key(v_phone)));
    if (select count(*) from appointments a
         where _phone_key(a.customer_phone) = _phone_key(v_phone)
           and a.status = 'confirmed'
           and a.starts_at > now()) >= v_settings.max_upcoming_per_phone then
      raise exception 'too_many_bookings';
    end if;
  end if;

  -- Serialise bookings for this date, so two customers can't both be given the last
  -- free specialist for any interval. Released when this transaction ends.
  perform pg_advisory_xact_lock(hashtext('de_lavandis_booking'), hashtext(p_date::text));

  v_reference := 'DL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  begin
    insert into appointments (
      reference, customer_name, customer_phone, starts_at, ends_at, price_npr, duration_min, manage_token_hash,
      consent_version, source
    ) values (
      v_reference, v_name, v_phone,
      v_start at time zone 'Asia/Kathmandu', v_end at time zone 'Asia/Kathmandu',
      v_total_price, v_total_min, _token_hash(v_token),
      nullif(btrim(coalesce(p_consent_version, '')), ''), p_source
    )
    returning id into v_booking;

    v_items := _assign_items(v_booking, p_service_ids, v_start);
  exception when exclusion_violation or unique_violation then
    raise exception 'slot_unavailable';
  end;

  -- Text messages (if turned on): the confirmation, with the customer's link, and a reminder.
  perform _notify(v_booking, 'confirmation', now(), v_token);
  perform _notify_reminder(v_booking);

  return jsonb_build_object(
    'reference', v_reference,
    'service_name', (select string_agg(i->>'service_name', ' + ') from jsonb_array_elements(v_items) as i),
    'date', p_date,
    'time', to_char(v_start, 'HH24:MI'),
    'end_time', to_char(v_end, 'HH24:MI'),
    'duration_min', v_total_min,
    'price_npr', v_total_price,
    'items', v_items,
    -- The customer's secret link. Returned once, here; only its hash is stored.
    'manage_token', v_token
  );
end;
$$;

-- An online booking by the customer. Self-service moves (manage_booking_reschedule)
-- also come through here, so they follow the online rules too, and may additionally
-- raise not_found, not_active or too_late.
--
-- p_consent_version is the date-stamped version of the terms and privacy policy the
-- customer agreed to (optional, so older five-argument calls keep working). The earlier
-- five-argument form is replaced, not overloaded, so calls are never ambiguous.
drop function if exists public.book_appointment_multi(text[], date, text, text, text);
create or replace function public.book_appointment_multi(
  p_service_ids text[],
  p_date date,
  p_time text,
  p_name text,
  p_phone text,
  p_consent_version text default null
)
returns jsonb
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  select _book(p_service_ids, p_date, p_time, p_name, p_phone, p_consent_version, 'online', true)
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

-- Self-service ------------------------------------------------------------------------
-- A customer holding their booking's secret link can see it, cancel it, or move it, until
-- change_cutoff_hours before it starts. The link is the only key: these functions return
-- nothing for an unknown link and never return the phone number.

-- The booking a link belongs to, as the customer may see it, or null.
create or replace function public.manage_booking_get(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
  v_cutoff integer;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into a from appointments where manage_token_hash = _token_hash(p_token);
  if not found then
    return null;
  end if;
  select change_cutoff_hours into v_cutoff from settings where id = 1;
  return jsonb_build_object(
    'reference', a.reference,
    'customer_name', a.customer_name,
    'status', a.status,
    'cancelled_by', a.cancelled_by,
    'date', to_char(a.starts_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD'),
    'time', to_char(a.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
    'end_time', to_char(a.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
    'duration_min', a.duration_min,
    'price_npr', a.price_npr,
    'cutoff_hours', v_cutoff,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => v_cutoff),
    'service_ids', (select coalesce(jsonb_agg(i.service_id order by i.position), '[]'::jsonb)
                      from appointment_items i where i.appointment_id = a.id),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'service_name', sv.name,
                'staff_name', st.name,
                'start', to_char(i.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
                'end', to_char(i.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
                'duration_min', i.duration_min,
                'price_npr', i.price_npr) order by i.position), '[]'::jsonb)
              from appointment_items i
              join services sv on sv.id = i.service_id
              join staff st on st.id = i.staff_id
             where i.appointment_id = a.id)
  );
end;
$$;

-- Locks and returns the booking for a change, or raises not_found / not_active / too_late.
create or replace function public._lock_for_change(p_token text)
returns appointments
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
  v_cutoff integer;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'not_found';
  end if;
  select * into a from appointments where manage_token_hash = _token_hash(p_token) for update;
  if not found then
    raise exception 'not_found';
  end if;
  if a.status <> 'confirmed' then
    raise exception 'not_active';
  end if;
  select change_cutoff_hours into v_cutoff from settings where id = 1;
  if a.starts_at <= now() + make_interval(hours => v_cutoff) then
    raise exception 'too_late';
  end if;
  return a;
end;
$$;

-- Cancels the booking: every specialist's time is released at once.
create or replace function public.manage_booking_cancel(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
begin
  a := _lock_for_change(p_token);
  update appointments set status = 'cancelled', cancelled_by = 'customer' where id = a.id;
  return manage_booking_get(p_token);
end;
$$;

-- Free start times for moving this booking: the same as available_slots_multi for its
-- treatments, but as if this booking were already cancelled, so its own specialists'
-- current times count as free. The cancellation happens inside a block that is always
-- undone; nothing is ever saved.
create or replace function public.manage_booking_slots(p_token text, p_date date)
returns table (slot_time text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
  v_services text[];
  v_slots text[];
begin
  a := _lock_for_change(p_token);
  select array_agg(service_id order by position) into v_services from appointment_items where appointment_id = a.id;
  begin
    update appointments set status = 'cancelled', cancelled_by = 'customer' where id = a.id;
    select array_agg(x.slot_time order by x.slot_time) into v_slots from available_slots_multi(v_services, p_date) x;
    raise exception using errcode = 'DLUND', message = 'undo';
  exception when sqlstate 'DLUND' then
    null; -- the update above is rolled back; v_slots keeps its value
  end;
  return query select unnest(coalesce(v_slots, '{}'::text[]));
end;
$$;

-- Moves the booking to another start time, same treatments, as one transaction: the old
-- booking is cancelled and a new one made (new reference and link). If the new time
-- can't be booked, nothing changes and the old booking stands.
create or replace function public.manage_booking_reschedule(p_token text, p_date date, p_time text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
  v_services text[];
  v_new jsonb;
begin
  a := _lock_for_change(p_token);
  select array_agg(service_id order by position) into v_services from appointment_items where appointment_id = a.id;
  -- Cancel first, so the customer's own booking neither blocks the new time nor counts
  -- against their per-number limit. Any failure below rolls this back too.
  perform set_config('de_lavandis.moving', 'on', true);
  update appointments set status = 'cancelled', cancelled_by = 'customer' where id = a.id;
  perform set_config('de_lavandis.moving', '', true);
  -- The moved booking carries over the consent given when it was first made.
  v_new := book_appointment_multi(v_services, p_date, p_time, a.customer_name, a.customer_phone, a.consent_version);
  return v_new || jsonb_build_object('replaces', a.reference);
end;
$$;

-- Dashboard bookings -----------------------------------------------------------------

-- A booking the salon makes for a walk-in or a phone call. See _book for the rules.
create or replace function public.admin_book_appointment(
  p_service_ids text[],
  p_date date,
  p_time text,
  p_name text,
  p_phone text,
  p_source text
)
returns jsonb
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  select _book(p_service_ids, p_date, p_time, p_name, p_phone, null,
               case when p_source in ('walk_in', 'phone') then p_source else 'invalid' end, false)
$$;

-- Start times the salon can book on p_date: today's earlier times included, a year
-- ahead, services hidden from the site included. With p_appointment, for moving that
-- booking: its own services, with its own current time counted as free. Worked out
-- inside a block that is always undone, so looking never changes anything.
create or replace function public.admin_slots(p_service_ids text[], p_date date, p_appointment uuid default null)
returns table (slot_time text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Kathmandu')::date;
  v_ids text[] := p_service_ids;
  v_slots text[];
begin
  if p_date is null or p_date < v_today or p_date > v_today + 366 then
    return;
  end if;
  if p_appointment is null then
    return query select * from _slots_for(v_ids, p_date, v_today::timestamp - interval '1 second', false);
    return;
  end if;

  select array_agg(i.service_id order by i.position) into v_ids
    from appointment_items i join appointments a on a.id = i.appointment_id
   where a.id = p_appointment and a.status = 'confirmed';
  if v_ids is null then
    return;
  end if;
  begin
    delete from appointment_items where appointment_id = p_appointment;
    select array_agg(t) into v_slots from _slots_for(v_ids, p_date, v_today::timestamp - interval '1 second', false) as t;
    raise exception using errcode = 'DLUND';
  exception when sqlstate 'DLUND' then
    null;
  end;
  return query select unnest(coalesce(v_slots, '{}'));
end;
$$;

-- Moves a confirmed booking to another date or time, in place: same reference, same
-- customer link, same prices. Its services are given to specialists afresh at the new
-- time. One transaction: if the new time can't be done, nothing changes.
-- Raises not_found, not_active, salon_closed or slot_unavailable.
create or replace function public.admin_move_appointment(p_appointment uuid, p_date date, p_time text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  a appointments%rowtype;
  v_now timestamp := now() at time zone 'Asia/Kathmandu';
  v_ids text[];
  v_prices integer[];
  v_total integer;
  v_time time;
  v_start timestamp;
  v_items jsonb;
begin
  select * into a from appointments where id = p_appointment for update;
  if a.id is null then
    raise exception 'not_found';
  end if;
  if a.status <> 'confirmed' then
    raise exception 'not_active';
  end if;
  if coalesce(p_time, '') !~ '^\d{2}:\d{2}$' or p_date is null then
    raise exception 'invalid_details';
  end if;
  if _salon_closed(p_date) then
    raise exception 'salon_closed';
  end if;

  select array_agg(i.service_id order by i.position), array_agg(i.price_npr order by i.position)
    into v_ids, v_prices
    from appointment_items i where i.appointment_id = a.id;
  select sum(sv.duration_min) into v_total from unnest(v_ids) as u(id) join services sv on sv.id = u.id;

  v_time := p_time::time;
  v_start := p_date + v_time;
  if v_ids is null or not _fits_hours(p_date, v_time, v_total)
     or p_date < v_now::date or p_date > v_now::date + 366 then
    raise exception 'slot_unavailable';
  end if;

  perform pg_advisory_xact_lock(hashtext('de_lavandis_booking'), hashtext(p_date::text));
  begin
    delete from appointment_items where appointment_id = a.id;
    v_items := _assign_items(a.id, v_ids, v_start, v_prices);
    update appointments
       set starts_at = v_start at time zone 'Asia/Kathmandu',
           ends_at = (v_start + make_interval(mins => v_total)) at time zone 'Asia/Kathmandu',
           duration_min = v_total
     where id = a.id;
  exception when exclusion_violation or unique_violation then
    raise exception 'slot_unavailable';
  end;

  return jsonb_build_object(
    'reference', a.reference,
    'date', p_date,
    'time', to_char(v_start, 'HH24:MI'),
    'end_time', to_char(v_start + make_interval(mins => v_total), 'HH24:MI'),
    'items', v_items
  );
end;
$$;

-- Text messages ----------------------------------------------------------------------
-- An outbox: the database queues a message whenever a booking is made, moved or cancelled,
-- whichever route did it (the site, the dashboard, a customer's link). The app sends what's
-- due (lib/notify) and records the outcome here. Nothing is queued while messages are
-- turned off, or for demo bookings.

create table if not exists public.notifications (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  kind           text not null check (kind in ('confirmation', 'reminder', 'moved', 'cancelled')),
  to_phone       text not null,
  -- The customer's private link, for the confirmation only. A booking stores just the
  -- link's hash, so the link is kept here until the message is sent or given up on,
  -- then erased.
  link_token     text,
  send_after     timestamptz not null default now(),
  status         text not null default 'queued'
                 check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts       integer not null default 0,
  locked_until   timestamptz,
  last_error     text check (char_length(last_error) <= 300),
  provider_ref   text check (char_length(provider_ref) <= 200),
  sent_at        timestamptz,
  created_at     timestamptz not null default now(),
  check (link_token is null or status in ('queued', 'sending'))
);
create index if not exists notifications_due_idx on public.notifications (status, send_after);
create index if not exists notifications_appointment_idx on public.notifications (appointment_id);
create index if not exists notifications_created_idx on public.notifications (created_at desc);

-- Queues one message for a booking, if messages are on and it isn't demo data. Internal.
create or replace function public._notify(p_appointment uuid, p_kind text, p_after timestamptz default now(), p_token text default null)
returns void
language plpgsql
volatile
set search_path = public, pg_temp
as $$
begin
  insert into notifications (appointment_id, kind, to_phone, send_after, link_token)
  select a.id, p_kind, a.customer_phone, p_after, p_token
    from appointments a, settings st
   where a.id = p_appointment and st.id = 1 and st.notifications_enabled and not a.is_demo;
end;
$$;

-- Queues the reminder for a confirmed booking: reminder_hours before it starts, and only if
-- that's still more than an hour away (a booking made the day before needs no reminder).
create or replace function public._notify_reminder(p_appointment uuid)
returns void
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_at timestamptz;
begin
  select a.starts_at - make_interval(hours => st.reminder_hours) into v_at
    from appointments a, settings st
   where a.id = p_appointment and st.id = 1 and a.status = 'confirmed';
  if v_at is not null and v_at > now() + interval '1 hour' then
    perform _notify(p_appointment, 'reminder', v_at);
  end if;
end;
$$;

-- Keeps the queue in step with a booking's changes. A customer moving their own booking
-- through their link gets the new booking's confirmation instead of a cancellation notice
-- for the old one (manage_booking_reschedule marks that cancellation as part of a move).
create or replace function public._appointment_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.is_demo then
    return null;
  end if;
  if new.status = 'confirmed' and old.status = 'confirmed' and new.starts_at <> old.starts_at then
    update notifications set status = 'skipped', link_token = null, last_error = 'The booking moved'
     where appointment_id = new.id and kind = 'reminder' and status = 'queued';
    perform _notify(new.id, 'moved');
    perform _notify_reminder(new.id);
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    update notifications set status = 'skipped', link_token = null, last_error = 'The booking was cancelled'
     where appointment_id = new.id and status = 'queued';
    if coalesce(current_setting('de_lavandis.moving', true), '') <> 'on' then
      perform _notify(new.id, 'cancelled');
    end if;
  elsif new.status in ('completed', 'no_show') and old.status = 'confirmed' then
    update notifications set status = 'skipped', link_token = null, last_error = 'The booking is over'
     where appointment_id = new.id and kind = 'reminder' and status = 'queued';
  elsif new.status = 'confirmed' and old.status <> 'confirmed' then
    perform _notify_reminder(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists appointments_notifications on public.appointments;
create trigger appointments_notifications
  after update of status, starts_at on public.appointments
  for each row execute function public._appointment_notifications();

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

-- Dashboard accounts -----------------------------------------------------------------
-- One account per person. Passwords are stored only as scrypt hashes (made by the app).
-- Sessions are stored here too, keyed by a hash of the cookie's random token, so signing
-- out or changing a password really ends a session. Read and written only by the
-- dashboard's server-side role; the public role has no access at all.

create table if not exists public.admin_users (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null,
  name                text not null check (char_length(btrim(name)) between 2 and 60),
  role                text not null check (role in ('owner', 'staff')),
  password_hash       text not null,
  active              boolean not null default true,
  failed_attempts     integer not null default 0,
  locked_until        timestamptz,
  password_changed_at timestamptz not null default now(),
  last_login_at       timestamptz,
  created_at          timestamptz not null default now(),
  constraint admin_users_email_normalised check (email = lower(btrim(email)) and email like '%_@_%')
);
create unique index if not exists admin_users_email_idx on public.admin_users (email);

create table if not exists public.admin_sessions (
  token_hash   text primary key,
  user_id      uuid not null references public.admin_users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent   text
);
create index if not exists admin_sessions_user_idx on public.admin_sessions (user_id);

-- Failed sign-ins, for the per-address limit. Old rows are trimmed by the app.
create table if not exists public.admin_login_failures (
  id    bigint generated always as identity primary key,
  ip    text not null,
  email text,
  at    timestamptz not null default now()
);
create index if not exists admin_login_failures_ip_idx on public.admin_login_failures (ip, at);

-- There must always be at least one active owner, so nobody can lock the salon out of
-- its own dashboard by deactivating or demoting the last one.
create or replace function public._keep_an_owner()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.role = 'owner' and old.active
     and (new.role <> 'owner' or not new.active)
     and not exists (
       select 1 from admin_users where id <> old.id and role = 'owner' and active
     ) then
    raise exception 'last_owner';
  end if;
  return new;
end;
$$;

drop trigger if exists admin_users_keep_an_owner on public.admin_users;
create trigger admin_users_keep_an_owner
  before update of role, active on public.admin_users
  for each row execute function public._keep_an_owner();

-- Payments -----------------------------------------------------------------------------
-- What the salon was paid for a booking, and how. Customers pay at the salon; staff record
-- each payment (a booking can be paid in parts, say cash and Fonepay). A payment is never
-- edited or deleted: an owner voids a wrong one, and the record keeps who did what, when.

create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  amount_npr     integer not null check (amount_npr between 1 and 10000000),
  method         text not null check (method in ('cash', 'fonepay', 'esewa', 'khalti', 'card', 'bank')),
  note           text not null default '' check (char_length(note) <= 120),
  recorded_by    uuid references public.admin_users (id) on delete set null,
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid references public.admin_users (id) on delete set null,
  -- Only a voided payment names who voided it. (The name can later become empty if that
  -- dashboard account is removed; the void itself stays.)
  check (voided_by is null or voided_at is not null)
);
create index if not exists payments_appointment_idx on public.payments (appointment_id);
create index if not exists payments_created_idx on public.payments (created_at);

-- A void stays a void, and nothing else about a payment can change.
create or replace function public._payment_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Removing a dashboard account blanks its name on payments (on delete set null): allowed.
  if new.appointment_id <> old.appointment_id or new.amount_npr <> old.amount_npr or new.method <> old.method
     or new.note <> old.note or new.created_at <> old.created_at
     or (new.recorded_by is distinct from old.recorded_by and new.recorded_by is not null) then
    raise exception 'payment_fixed';
  end if;
  if old.voided_at is not null
     and (new.voided_at is distinct from old.voided_at
          or (new.voided_by is distinct from old.voided_by and new.voided_by is not null)) then
    raise exception 'payment_voided';
  end if;
  return new;
end;
$$;

drop trigger if exists payments_guard on public.payments;
create trigger payments_guard
  before update on public.payments
  for each row execute function public._payment_guard();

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
-- alone: it cannot move, re-price, delete or insert bookings or their services. It manages
-- dashboard accounts and sessions; the public role cannot see them at all.

alter table public.services enable row level security;
alter table public.settings enable row level security;
alter table public.staff enable row level security;
alter table public.staff_services enable row level security;
alter table public.staff_hours enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_items enable row level security;
alter table public.salon_closures enable row level security;
alter table public.staff_time_off enable row level security;
alter table public.notifications enable row level security;
alter table public.payments enable row level security;
alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.admin_login_failures enable row level security;

-- Public
drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services"
  on public.services for select to delavandis_anon using (active);

drop policy if exists "Public can read settings" on public.settings;
create policy "Public can read settings"
  on public.settings for select to delavandis_anon using (true);

drop policy if exists "Public can read closures" on public.salon_closures;
create policy "Public can read closures"
  on public.salon_closures for select to delavandis_anon using (true);

-- Dashboard: every row of the tables it manages. Privileges below limit what it can do.
do $$
declare
  t text;
begin
  foreach t in array array['services', 'settings', 'staff', 'staff_services', 'staff_hours',
                           'appointments', 'appointment_items', 'admin_users', 'admin_sessions',
                           'admin_login_failures', 'salon_closures', 'staff_time_off', 'notifications',
                           'payments'] loop
    execute format('drop policy if exists "Dashboard full row access" on public.%I', t);
    execute format(
      'create policy "Dashboard full row access" on public.%I for all to delavandis_admin using (true) with check (true)',
      t);
  end loop;
end;
$$;

-- Table privileges. Start from nothing, then grant exactly what each role needs.
revoke all on public.services, public.settings, public.staff, public.staff_services,
  public.staff_hours, public.appointments, public.appointment_items, public.admin_users,
  public.admin_sessions, public.admin_login_failures, public.salon_closures, public.staff_time_off,
  public.notifications, public.payments
  from public, delavandis_anon, delavandis_admin;
revoke all on sequence public.admin_login_failures_id_seq from public, delavandis_anon, delavandis_admin;

grant select on public.services, public.settings to delavandis_anon;
-- Closures: dates and reason only (the booking calendar shows them).
grant select (starts_on, ends_on, reason) on public.salon_closures to delavandis_anon;

grant select, insert, update on public.services to delavandis_admin;
grant select, update on public.settings to delavandis_admin;
grant select, insert, update on public.staff to delavandis_admin;
grant select, insert, delete on public.staff_services to delavandis_admin;
grant select, insert, delete on public.staff_hours to delavandis_admin;
grant select on public.appointments, public.appointment_items to delavandis_admin;
grant select, insert, update, delete on public.salon_closures, public.staff_time_off to delavandis_admin;
-- Messages: the server reads the queue and records each outcome. It can't add messages
-- (the database queues them), or change who they go to.
grant select on public.notifications to delavandis_admin;
-- Payments: recorded and voided, never edited or deleted (the trigger above enforces it).
grant select, insert on public.payments to delavandis_admin;
grant update (voided_at, voided_by) on public.payments to delavandis_admin;
grant update (status, attempts, locked_until, last_error, provider_ref, sent_at, link_token, send_after)
  on public.notifications to delavandis_admin;
grant update (status) on public.appointments to delavandis_admin;
-- Accounts: no deleting people (deactivate instead), sessions can be ended.
grant select, insert, update on public.admin_users to delavandis_admin;
grant select, insert, delete on public.admin_sessions to delavandis_admin;
grant update (last_seen_at) on public.admin_sessions to delavandis_admin;
grant select, insert, delete on public.admin_login_failures to delavandis_admin;
grant usage on sequence public.admin_login_failures_id_seq to delavandis_admin;

-- Function privileges. PostgreSQL lets everyone execute new functions by default,
-- so revoke that first. Internal helpers are callable by the owner only.
revoke all on function public._pick_staff(text, timestamp, integer, uuid) from public, delavandis_anon, delavandis_admin;
revoke all on function public._salon_closed(date) from public, delavandis_anon, delavandis_admin;
revoke all on function public._notify(uuid, text, timestamptz, text) from public, delavandis_anon, delavandis_admin;
revoke all on function public._notify_reminder(uuid) from public, delavandis_anon, delavandis_admin;
revoke all on function public._appointment_notifications() from public, delavandis_anon, delavandis_admin;
revoke all on function public._payment_guard() from public, delavandis_anon, delavandis_admin;
revoke all on function public._slots_for(text[], date, timestamp, boolean) from public, delavandis_anon, delavandis_admin;
revoke all on function public._assign_items(uuid, text[], timestamp, integer[]) from public, delavandis_anon, delavandis_admin;
revoke all on function public._fits_hours(date, time, integer) from public, delavandis_anon, delavandis_admin;
revoke all on function public._book(text[], date, text, text, text, text, text, boolean) from public, delavandis_anon, delavandis_admin;
revoke all on function public.admin_book_appointment(text[], date, text, text, text, text) from public, delavandis_anon;
revoke all on function public.admin_slots(text[], date, uuid) from public, delavandis_anon;
revoke all on function public.admin_move_appointment(uuid, date, text) from public, delavandis_anon;
revoke all on function public._item_blocked_until_default() from public, delavandis_anon, delavandis_admin;
revoke all on function public._selected_services(text[]) from public, delavandis_anon, delavandis_admin;
revoke all on function public._sequence_fits(text[], integer[], timestamp) from public, delavandis_anon, delavandis_admin;
revoke all on function public._appointment_status_to_items() from public, delavandis_anon, delavandis_admin;
revoke all on function public._check_item_staff() from public, delavandis_anon, delavandis_admin;
revoke all on function public._keep_an_owner() from public, delavandis_anon, delavandis_admin;
revoke all on function public._phone_key(text) from public, delavandis_anon, delavandis_admin;
revoke all on function public._token_hash(text) from public, delavandis_anon, delavandis_admin;
revoke all on function public._lock_for_change(text) from public, delavandis_anon, delavandis_admin;
revoke all on function public._record_cancelled_by() from public, delavandis_anon, delavandis_admin;
revoke all on function public.manage_booking_get(text) from public;
revoke all on function public.manage_booking_cancel(text) from public;
revoke all on function public.manage_booking_slots(text, date) from public;
revoke all on function public.manage_booking_reschedule(text, date, text) from public;
revoke all on function public.available_slots(text, date) from public;
revoke all on function public.available_slots_multi(text[], date) from public;
revoke all on function public.book_appointment(text, date, text, text, text) from public;
revoke all on function public.book_appointment_multi(text[], date, text, text, text, text) from public;
revoke all on function public.admin_set_staff_services(uuid, text[]) from public, delavandis_anon;
revoke all on function public.admin_set_staff_hours(uuid, jsonb) from public, delavandis_anon;

grant execute on function public.available_slots(text, date) to delavandis_anon, delavandis_admin;
grant execute on function public.available_slots_multi(text[], date) to delavandis_anon, delavandis_admin;
grant execute on function public.book_appointment(text, date, text, text, text) to delavandis_anon, delavandis_admin;
grant execute on function public.book_appointment_multi(text[], date, text, text, text, text) to delavandis_anon, delavandis_admin;
grant execute on function public.manage_booking_get(text) to delavandis_anon;
grant execute on function public.manage_booking_cancel(text) to delavandis_anon;
grant execute on function public.manage_booking_slots(text, date) to delavandis_anon;
grant execute on function public.manage_booking_reschedule(text, date, text) to delavandis_anon;
grant execute on function public.admin_set_staff_services(uuid, text[]) to delavandis_admin;
grant execute on function public.admin_book_appointment(text[], date, text, text, text, text) to delavandis_admin;
grant execute on function public.admin_slots(text[], date, uuid) to delavandis_admin;
grant execute on function public.admin_move_appointment(uuid, date, text) to delavandis_admin;
grant execute on function public.admin_set_staff_hours(uuid, jsonb) to delavandis_admin;

commit;
