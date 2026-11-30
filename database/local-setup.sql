-- De Lavandis on local PostgreSQL: one-time setup of roles and database permissions.
--
-- Run this FIRST, as the PostgreSQL administrator (usually "postgres"), while connected
-- to the de_lavandis database. In pgAdmin: right-click de_lavandis > Query Tool.
--
-- It is safe to re-run. It never drops or resets anything, and never changes a role
-- it did not create:
--   * Each of the three roles is created only if no role of that name exists.
--   * If a role of that name already exists, its attributes and password are left
--     alone. The script stops with an error if an existing role is a superuser, can
--     bypass row-level security, or can create roles or databases, because the app
--     must never connect with those powers.
--
-- Roles (all NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOBYPASSRLS, NOREPLICATION):
--   delavandis_owner  Owns the tables and functions. Used only to run schema.sql and
--                     seed-demo.sql. The app never connects as this role.
--   delavandis_anon   The public website. May read active services and the settings
--                     row, and call available_slots() and book_appointment(). Nothing else.
--   delavandis_admin  The owner dashboard, on the server. Reads and updates what the
--                     dashboard manages. Cannot delete appointments or change the schema.
--
-- New roles are created WITHOUT a password, so nobody can sign in as them yet. Set each
-- password afterwards in pgAdmin (Login/Group Roles > role > Properties > Definition),
-- so the password is not saved in query history. See README.md.

do $$
begin
  if current_database() <> 'de_lavandis' then
    raise exception 'Connect to the de_lavandis database before running this file (connected to %).', current_database();
  end if;
end;
$$;

-- Roles -------------------------------------------------------------------------------

do $$
declare
  r text;
  existing pg_roles%rowtype;
begin
  foreach r in array array['delavandis_owner', 'delavandis_anon', 'delavandis_admin'] loop
    select * into existing from pg_roles where rolname = r;
    if not found then
      execute format(
        'create role %I login nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls',
        r);
      raise notice 'Created role %. Set its password in pgAdmin before connecting.', r;
    elsif existing.rolsuper or existing.rolbypassrls or existing.rolcreaterole or existing.rolcreatedb then
      raise exception 'Role % already exists with superuser, bypass-RLS, create-role or create-database rights. '
        'It may belong to something else, so this script will not use or change it. Stopping.', r;
    else
      raise notice 'Role % already exists. Leaving its attributes and password unchanged.', r;
    end if;
  end loop;
end;
$$;

-- Database and schema access ----------------------------------------------------------
-- Only the three app roles (and administrators) may connect to this database.

revoke all on database de_lavandis from public;
grant connect on database de_lavandis to delavandis_owner, delavandis_anon, delavandis_admin;

-- Nobody but the owner may create objects in the public schema. (PostgreSQL 15+
-- already denies this to PUBLIC; this makes it explicit on older versions too.)
revoke create on schema public from public;
grant usage, create on schema public to delavandis_owner;
grant usage on schema public to delavandis_anon, delavandis_admin;

-- The appointment overlap constraint needs btree_gist. Installed here by the
-- administrator, so the owner role needs no extra rights for it.
create extension if not exists btree_gist;
