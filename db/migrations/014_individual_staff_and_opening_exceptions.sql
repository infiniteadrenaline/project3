-- Individual staff accountability, fast shared-device sign-in, and
-- date-specific opening exceptions.

-- 1. Retire the shared `workspace` role.
--
-- Migration 012 introduced `workspace` as a staff role: one login per
-- restaurant, used by the floor tablet. That made the device's identity the
-- restaurant's identity, so an order accepted at the pass could not be
-- attributed to anyone. The shared workspace is now an access environment
-- (a device mode) rather than a role, and every session belongs to a person.
--
-- Existing workspace accounts become waiters. That is not a demotion: waiter
-- and workspace held exactly the same capabilities (messages, reservations,
-- orders, kitchen), so nobody loses access to anything. A manager can delete
-- the row once individual accounts exist.
update staff_users set role = 'waiter' where role = 'workspace';

drop index if exists staff_users_one_workspace;

alter table staff_users drop constraint if exists staff_users_role_check;
alter table staff_users
  add constraint staff_users_role_check
  check (role in ('manager','waiter','kitchen'));

comment on column staff_users.role is
  'manager = administrative console; waiter = floor and messages; kitchen = order tickets. Every account is one person.';

-- 2. A short PIN so a shared tablet can change operator without a full password.
--
-- A PIN is a convenience for a device that already sits behind the counter, not
-- a replacement for the password: it is optional, it is set by the account
-- holder (or reset by a manager), and a wrong PIN counts against the same
-- lock-out budget as a wrong password. Uniqueness within a restaurant is
-- enforced in the application, because two people sharing a till code would
-- make the attribution the PIN exists to provide meaningless.
alter table staff_users
  add column pin_hash text,
  add column pin_set_at timestamptz;

comment on column staff_users.pin_hash is
  'bcrypt hash of a 4-6 digit shift PIN, or null when the account has none.';

-- 3. Date-specific opening exceptions.
--
-- opening_hours stays the weekly default. This table holds the overrides, one
-- row per closed/re-timed date, so closing one Thursday cannot affect any other
-- Thursday. A row here always wins over the weekly row for that weekday.
create table opening_exceptions (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  date          date not null,
  is_closed     boolean not null default false,
  opens_at      time,
  closes_at     time,
  note          text,
  created_by    uuid references staff_users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, date),
  -- A closed date carries no hours; an open one must carry both.
  constraint opening_exceptions_shape check (
    (is_closed and opens_at is null and closes_at is null)
    or (not is_closed and opens_at is not null and closes_at is not null)
  )
);

create index opening_exceptions_range_idx on opening_exceptions (restaurant_id, date);

comment on table opening_exceptions is
  'Per-date overrides of the weekly schedule. The date is a restaurant-local calendar date, never an instant.';

-- 4. Remember that a sign-in happened on a shared device.
--
-- The flag belongs to the session, not the account: the same waiter signing in
-- on their own phone is not on a shared device. It only drives UI affordances
-- (a visible "switch operator" control, a shorter idle sign-out), never
-- permissions, so a mistake here cannot widen access.
alter table sessions
  add column shared_device boolean not null default false;

comment on column sessions.shared_device is
  'True for sign-ins on a floor tablet or counter terminal; affects UI only, never authorisation.';

