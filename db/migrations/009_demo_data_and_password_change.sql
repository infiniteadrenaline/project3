-- Separate seeded demonstration data from real restaurants, and let a staff
-- member change their own password.
--
-- 1. Demo flag.
--
-- `db/seed.ts` creates a fully populated restaurant so the app can be tried out
-- without data entry. That data is fictional: invented dishes, invented staff,
-- an invented address and phone number. Once real owners provision restaurants
-- on the same database, an unfiltered directory shows the invented restaurant
-- next to the real ones, which reads as a genuine business to a guest.
--
-- The flag is set by the seed itself and never by the provisioning route, so a
-- restaurant created through the product is public by construction. The
-- directory filters on it; direct storefront links still resolve, because the
-- seeded restaurant is how a new deployment is demonstrated and its URL may
-- already be shared.
--
-- Defaulting to false is deliberate: every existing real restaurant becomes
-- public, and only rows the seed explicitly marks are hidden.
alter table restaurants
  add column if not exists is_demo boolean not null default false;

-- The directory query filters on this, ordered by name.
create index if not exists restaurants_public_idx
  on restaurants (lower(name), slug)
  where is_demo = false;

-- 2. Self-service password change.
--
-- Managers create staff accounts with a temporary password, and the API has
-- always accepted a `password` update, but nothing in the UI let an employee
-- replace a password they were told in person. Without this, a leaked
-- temporary password can only be fixed by a manager re-issuing another one.
--
-- `password_changed_at` records when the credential last changed. It serves two
-- purposes: a manager can see which accounts still use an initial password, and
-- `getStaffSession` refuses any session created at or before this instant, so a
-- revoked cookie stops working even if its row survives the delete.
--
-- It is not a "must change on first login" gate: forcing a redirect would break
-- the offline-first flow of a waiter picking up a shift, and the requirement
-- here is a usable credential workflow, not a policy engine.
alter table staff_users
  add column if not exists password_changed_at timestamptz;
