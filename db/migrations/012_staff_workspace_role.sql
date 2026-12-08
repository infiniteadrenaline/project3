-- A shared staff workspace: one operational login per restaurant.
--
-- The team currently signs in with individual accounts. On a shared tablet that
-- is the wrong shape: the device would sit signed in as whichever person opened
-- it, and a cook would have to wait for a waiter to relay an order. The
-- workspace is a distinct identity — it is not a waiter account, not a manager
-- account, and not owned by any one employee.
--
-- Individual waiter/kitchen/manager roles are kept: the schema and the APIs
-- already handle them, and a restaurant that later wants per-person attribution
-- should not need another migration. What changes is that the workspace becomes
-- the account the shared device uses.
--
-- Capabilities (enforced in lib/auth.ts and lib/orders.ts, not here):
--   workspace = everything the floor and the kitchen need — messages,
--   reservations, orders, seating, preparation — and nothing administrative.
--   Menus, team, settings and billing stay with manager and owner.

alter table staff_users drop constraint if exists staff_users_role_check;
alter table staff_users
  add constraint staff_users_role_check
  check (role in ('manager','waiter','kitchen','workspace'));

-- One workspace per restaurant. Two would mean two identities claiming the same
-- shared device, which defeats the point and makes "which one is on the tablet?"
-- unanswerable.
create unique index if not exists staff_users_one_workspace
  on staff_users (restaurant_id)
  where role = 'workspace';

comment on column staff_users.role is
  'manager = owner-level console; workspace = the shared floor+kitchen login; waiter/kitchen = individual accounts retained for future per-person attribution.';
