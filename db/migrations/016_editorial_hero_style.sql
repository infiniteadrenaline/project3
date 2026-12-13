-- Adds the house hero: a full-bleed photograph with the headline set over it.
--
-- `image_overlay` deliberately renders the photograph with nothing drawn on top
-- (a test enforces that), so the design's scrimmed hero needs its own value
-- rather than changing what `image_overlay` means. Existing rows keep their
-- current style; only the default for new restaurants moves.
alter table restaurants
  drop constraint if exists restaurants_hero_style_valid;

alter table restaurants
  add constraint restaurants_hero_style_valid
    check (hero_style in ('editorial', 'image_overlay', 'solid', 'split', 'banner'));

alter table restaurants
  alter column hero_style set default 'editorial';
