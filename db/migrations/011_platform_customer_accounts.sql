-- Platform-wide customer identity.
--
-- Customers used to exist only per restaurant: `customers` carried a
-- restaurant_id and `(restaurant_id, email)` was the unique key. That worked
-- while the customer experience was anonymous, but it cannot support one login
-- that follows a person between restaurants. This migration splits the identity
-- (one row per person, in `customer_accounts`) from the restaurant-scoped
-- profile (`customers`, which keeps its restaurant_id and its history links).
--
-- Nothing is deleted. Existing `customers` rows keep their ids, so orders,
-- reservations and conversations keep pointing at them; each row simply gains
-- the account it belongs to.

create table customer_accounts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  name          text not null,
  phone         text,
  password_hash text not null,
  status        text not null default 'active' check (status in ('active','disabled')),
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

-- One person, one login. Case-insensitive because "Ana@Example.com" and
-- "ana@example.com" are the same mailbox.
create unique index customer_accounts_email_key on customer_accounts (lower(email));

-- The restaurant-scoped profile now points at the identity it belongs to.
-- ON DELETE SET NULL rather than CASCADE: deleting an identity must not take a
-- restaurant's order history with it.
alter table customers
  add column if not exists account_id uuid references customer_accounts(id) on delete set null;

create index if not exists customers_account_idx on customers (account_id);

-- The password lives on the account now. The column stays (dropping it would
-- discard data this migration has not finished proving it copied correctly) but
-- is no longer required, because a profile row created when an existing account
-- visits a new restaurant has no password of its own.
alter table customers alter column password_hash drop not null;

-- Backfill: one account per distinct address.
--
-- When the same address registered at two restaurants it may hold two
-- different password hashes. There is no way to honour both, so the most
-- recently created profile wins — the credential the person set last is the one
-- they are most likely to remember. The conflict is written to audit_log below
-- so it is visible rather than silent.
insert into customer_accounts (email, name, phone, password_hash, created_at)
select distinct on (lower(c.email))
       c.email, c.name, c.phone, c.password_hash, c.created_at
  from customers c
 order by lower(c.email), c.created_at desc;

update customers c
   set account_id = a.id
  from customer_accounts a
 where c.account_id is null
   and lower(c.email) = lower(a.email);

-- Record every address that had more than one password, per restaurant, so an
-- operator can see which logins changed under this migration.
insert into audit_log (restaurant_id, action, entity, entity_id, detail)
select c.restaurant_id,
       'customer.identity_merged',
       'customer',
       c.id,
       jsonb_build_object(
         'system_generated', true,
         'migration', '011_platform_customer_accounts',
         'email', lower(c.email),
         'password_source_customer_id', winner.id,
         'reason', 'Several restaurant-scoped profiles shared this email. They now resolve to one platform account whose password is the most recently set.'
       )
  from customers c
  join lateral (
        select d.id, d.password_hash
          from customers d
         where lower(d.email) = lower(c.email)
         order by d.created_at desc
         limit 1
       ) winner on true
 where exists (
     select 1
       from customers other
      where lower(other.email) = lower(c.email)
        and other.password_hash is distinct from winner.password_hash
   )
   and c.password_hash is distinct from winner.password_hash;

-- Customer sessions become account-scoped, so they can follow the person across
-- restaurants. Existing sessions are carried over rather than dropped: their
-- cookie is still valid and their account is known.
alter table sessions
  add column if not exists customer_account_id uuid references customer_accounts(id) on delete cascade;

-- A customer session is not scoped to a restaurant any more.
alter table sessions alter column restaurant_id drop not null;

update sessions s
   set customer_account_id = c.account_id,
       restaurant_id = null
  from customers c
 where s.subject_type = 'customer'
   and s.customer_id = c.id
   and c.account_id is not null;

-- Anonymous guest sessions are gone. Deleting them is not a data loss: a
-- session is a bearer credential, not history. The guest rows themselves
-- (conversations, orders, reservations) stay untouched below.
delete from sessions where subject_type = 'guest';

alter table sessions drop constraint if exists sessions_subject_type_check;
alter table sessions
  add constraint sessions_subject_type_check check (subject_type in ('staff','customer'));

-- Exactly one kind of subject per row, and the columns that matter are present.
alter table sessions drop constraint if exists sessions_scope_check;
alter table sessions
  add constraint sessions_scope_check check (
    (subject_type = 'staff'    and staff_user_id is not null and restaurant_id is not null)
    or
    (subject_type = 'customer' and customer_account_id is not null)
  );

-- Legacy anonymous records.
--
-- Guest conversations, orders and reservations cannot be attributed to a person:
-- the only link was a random token in a browser cookie, which is a device, not
-- an identity. Claiming them automatically would risk handing one guest's
-- history to whoever next signs in on that device. So they are kept exactly as
-- they are — staff still see them, names and contact details intact — and simply
-- stop being reachable from the customer side.
--
-- The columns stay so the rows remain identifiable as pre-migration guest data.
comment on column conversations.guest_session_token is
  'Legacy anonymous thread from before platform accounts. Not an identity; never used for access.';
comment on column orders.guest_session_token is
  'Legacy anonymous order from before platform accounts. Not an identity; never used for access.';
comment on column reservations.guest_session_token is
  'Legacy anonymous booking from before platform accounts. Not an identity; never used for access.';
comment on column customers.password_hash is
  'Deprecated: the credential lives on customer_accounts. Kept for the migration audit trail only.';

-- Customer sign-in is platform-level: the account is not attached to a
-- restaurant, and a failed attempt must be recorded even when the address has
-- never transacted anywhere. `audit_log.restaurant_id` was NOT NULL because
-- every prior entry was a restaurant action, so it becomes nullable here.
--
-- Reads are unaffected: every restaurant-scoped audit view filters on
-- restaurant_id, so platform rows simply do not appear in a restaurant's log.
alter table audit_log alter column restaurant_id drop not null;
