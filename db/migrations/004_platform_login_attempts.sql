-- Failed owner sign-in attempts, for lock-out.
--
-- `audit_log` cannot hold these: its restaurant_id is NOT NULL, and an owner
-- signing in has no restaurant yet (that is the whole point of platform
-- accounts). Rather than weaken that table, owner attempts get their own.

create table platform_login_attempts (
  id         bigserial primary key,
  email_key  text not null,
  reason     text not null,
  created_at timestamptz not null default now()
);

create index platform_login_attempts_key_idx on platform_login_attempts (email_key, created_at desc);
