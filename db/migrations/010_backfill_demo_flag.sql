-- Marks the seeded demonstration restaurant on databases that ran the seed
-- before `is_demo` existed.
--
-- The predicate is deliberately narrow: the seed's slug *and* its seeded
-- contact address must both match. A real restaurant can plausibly be called
-- Osteria Lumina, but it will not be reached at the seed's own inbox, so this
-- cannot hide a business someone actually operates.
update restaurants
   set is_demo = true
 where slug = 'osteria-lumina'
   and lower(coalesce(email, '')) = 'ciao@osterialumina.com';
