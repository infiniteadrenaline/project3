-- Platform accounts: restaurant owners who exist before any restaurant does.
--
-- `staff_users` cannot hold them: that table's restaurant_id is NOT NULL by
-- design, because a worker without a restaurant is meaningless. An owner is a
-- platform-level identity that may later own one or more restaurants, so it
-- lives in its own table and restaurants point back at it.

create table platform_accounts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  name          text not null,
  password_hash text not null,
  status        text not null default 'active' check (status in ('active','disabled')),
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

-- Case-insensitive uniqueness: "Owner@Example.com" and "owner@example.com"
-- are the same person, so they must not become two accounts.
create unique index platform_accounts_email_key on platform_accounts (lower(email));

-- Ownership link. Nullable so existing restaurants (Osteria Lumina) keep
-- working untouched, and ON DELETE SET NULL so removing an account never
-- destroys a restaurant or its operational history.
alter table restaurants
  add column owner_account_id uuid references platform_accounts(id) on delete set null;

create index restaurants_owner_idx on restaurants (owner_account_id);

-- Sessions for platform accounts, mirroring the existing `sessions` table:
-- opaque random tokens, hashed at rest, with an expiry. restaurant_id is
-- deliberately absent — an owner session is not scoped to a restaurant.
create table platform_sessions (
  id                uuid primary key default gen_random_uuid(),
  token_hash        text not null unique,
  platform_account_id uuid not null references platform_accounts(id) on delete cascade,
  user_agent        text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null
);

create index platform_sessions_expiry_idx on platform_sessions (expires_at);
create index platform_sessions_account_idx on platform_sessions (platform_account_id);
