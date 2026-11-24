-- Owner actions reach the manager APIs through a platform session, so there is
-- no staff_users row to point at and `audit_log.staff_user_id` was written as
-- NULL. That kept the action honest but anonymous: "someone changed the menu"
-- with no way to say who.
--
-- Filling staff_user_id with the owner's mirrored manager row would be worse
-- than the null. That row is a convenience copy created at provisioning so the
-- owner can sign in through the staff form; it may be deactivated or renamed,
-- and attributing an owner's change to it would misrepresent a platform
-- identity as a shift worker.
--
-- So record the platform account in its own column. Exactly one of the two
-- attribution columns is set for any given row, which makes the actor's kind
-- readable without a join to guess at.

alter table audit_log
  add column if not exists platform_account_id uuid references platform_accounts(id) on delete set null;

-- An action is attributable to exactly one identity. Rows written before this
-- migration have neither (staff_session owner actions) or a staff id.
alter table audit_log drop constraint if exists audit_log_one_actor;
alter table audit_log
  add constraint audit_log_one_actor
  check (staff_user_id is null or platform_account_id is null);

create index if not exists audit_log_platform_account_idx
  on audit_log (platform_account_id, created_at desc);

-- Owner-driven changes recorded before this migration cannot be re-attributed:
-- the identity was discarded at write time and the rows only carry a null. Flag
-- the gap so an operator knows it is pre-existing rather than a fault.
--
-- The marker carries no actor at all, which is how a reader tells it apart from
-- a real action: both attribution columns are null and `entity` is 'system', a
-- value no user-driven action uses. Any audit view should render it as a
-- migration notice rather than as somebody's change.
insert into audit_log (restaurant_id, action, entity, entity_id, detail)
select r.id,
       'audit.attribution_gap',
       'system',
       r.id,
       jsonb_build_object(
         'system_generated', true,
         'migration', '006_audit_platform_actor',
         'reason',
         'audit_log rows from before migration 006 have staff_user_id = null for owner actions; the platform identity was not recorded and cannot be recovered.'
       )
  from restaurants r
 where not exists (
     select 1 from audit_log a
      where a.restaurant_id = r.id and a.action = 'audit.attribution_gap'
   );
