-- Remove the seeded demonstration restaurant, and the flag that marked it.
--
-- `db/seed.ts` used to insert a fully populated fictional restaurant on every
-- fresh setup: invented dishes, an invented address and phone number, invented
-- staff accounts with a published password. It is gone. A deployment now starts
-- with no restaurants at all, and the first one is created by a real owner
-- through /owner, so no setup step can put a business in the directory that a
-- guest might walk into.
--
-- This migration removes the row from databases that already ran the old seed.
-- The predicate is deliberately narrow, and every clause has to hold:
--
--   * the exact seed slug,
--   * the exact seed contact address,
--   * still flagged as demo,
--   * and owned by nobody.
--
-- A real restaurant can plausibly be called "Osteria Lumina", but it will not be
-- reached at the seed's own inbox, it will not carry the demo flag (provisioning
-- never sets it), and it will have an owner account. Requiring all four means a
-- business someone actually operates can never match. Orders, reservations,
-- conversations, menu rows and staff rows go with it through the existing
-- `on delete cascade` foreign keys.
delete from restaurants
 where slug = 'osteria-lumina'
   and lower(coalesce(email, '')) = 'ciao@osterialumina.com'
   and is_demo = true
   and owner_account_id is null;

-- The flag has no meaning once the only thing that ever set it is gone, and
-- leaving it would invite a future "show sample data" shortcut.
alter table restaurants drop column if exists is_demo;
