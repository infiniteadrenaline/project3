-- Migration 002 added `timezone` as `text not null default 'UTC'`, which had two
-- consequences: every restaurant that existed at the time silently inherited
-- UTC, and every restaurant created afterwards would too unless the caller
-- remembered to pass a zone. Opening hours and reservation times are wall-clock
-- times interpreted in this column, so a Portland restaurant told it is in UTC
-- shifts its whole day by seven or eight hours.
--
-- This migration removes the default so a timezone must be stated explicitly,
-- and flags any row still sitting on UTC for a human to confirm. It does not
-- guess a zone: the correct value cannot be derived from the data, and a wrong
-- guess is worse than an obvious one.
--
-- Seeded restaurants are unaffected — the seed writes its zone explicitly.

-- 1. No more silent UTC for new rows. Existing rows keep whatever they hold;
--    NOT NULL is unaffected because the value is still required at insert time.
alter table restaurants alter column timezone drop default;

-- 2. Guard against a blank zone slipping through now that there is no default.
alter table restaurants drop constraint if exists restaurants_timezone_not_blank;
alter table restaurants
  add constraint restaurants_timezone_not_blank check (length(btrim(timezone)) > 0);

-- 3. Record every restaurant still on UTC so an operator can confirm or correct
--    it from Manager → Restaurant. Written to the audit log because that table
--    already survives migrations and is visible without shell access.
insert into audit_log (restaurant_id, action, entity, entity_id, detail)
select r.id,
       'restaurant.timezone.needs_review',
       'restaurant',
       r.id,
       jsonb_build_object(
         'timezone', r.timezone,
         'reason',
         'Inherited the UTC default from migration 002. Set the real zone in Manager -> Restaurant.'
       )
  from restaurants r
 where r.timezone = 'UTC'
   and not exists (
     select 1
       from audit_log a
      where a.restaurant_id = r.id
        and a.action = 'restaurant.timezone.needs_review'
   );
