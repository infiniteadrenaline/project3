-- Adopt the house design: gold accent, wine button, warm paper ground,
-- Playfair over DM Sans, square corners, hairline rules.
--
-- 007 and 015 shipped the previous defaults (terracotta #c2410c, Fraunces,
-- rounded corners, elevated shadows). Changing a column default does not
-- rewrite rows that already exist, so the first block covers restaurants
-- created from now on and the second block migrates the ones already stored.
--
-- The update is guarded per column: a value is only replaced when it still
-- equals the old default. Anything an owner has deliberately chosen survives,
-- which keeps this safe to run against a database that has real settings in it.

alter table restaurants
  alter column primary_color set default '#b99a5d',
  alter column background_color set default '#fbf8f1',
  alter column button_color set default '#b99a5d',
  alter column heading_font set default 'playfair',
  alter column body_font set default 'dm-sans',
  alter column accent_font set default 'dm-sans',
  alter column heading_weight set default 500,
  alter column heading_tracking set default -0.045,
  alter column surface_treatment set default 'outlined',
  alter column button_shape set default 'square',
  alter column media_shape set default 'square',
  alter column nav_style set default 'transparent',
  alter column menu_style set default 'editorial',
  alter column featured_style set default 'spotlight',
  alter column hours_style set default 'list';

update restaurants set
  primary_color     = case when primary_color     = '#c2410c'  then '#b99a5d' else primary_color     end,
  accent_color      = case when accent_color      = '#c2410c'  then '#b99a5d' else accent_color      end,
  background_color  = case when background_color  = '#fdfbf7'  then '#fbf8f1' else background_color  end,
  button_color      = case when button_color      = '#c2410c'  then '#b99a5d' else button_color      end,
  heading_font      = case when heading_font      = 'fraunces' then 'playfair' else heading_font     end,
  body_font         = case when body_font         = 'inter'    then 'dm-sans'  else body_font        end,
  accent_font       = case when accent_font       = 'inter'    then 'dm-sans'  else accent_font      end,
  heading_weight    = case when heading_weight    = 600        then 500        else heading_weight    end,
  heading_tracking  = case when heading_tracking  = -0.02      then -0.045     else heading_tracking  end,
  surface_treatment = case when surface_treatment = 'elevated' then 'outlined' else surface_treatment end,
  button_shape      = case when button_shape      = 'rounded'  then 'square'   else button_shape      end,
  media_shape       = case when media_shape       = 'rounded'  then 'square'   else media_shape       end,
  nav_style         = case when nav_style         = 'solid'    then 'transparent' else nav_style      end,
  menu_style        = case when menu_style        = 'cards'    then 'editorial' else menu_style       end,
  featured_style    = case when featured_style    = 'cards'    then 'spotlight' else featured_style   end,
  hours_style       = case when hours_style       = 'calendar' then 'list'     else hours_style       end
where
  primary_color = '#c2410c'
  or accent_color = '#c2410c'
  or background_color = '#fdfbf7'
  or button_color = '#c2410c'
  or heading_font = 'fraunces'
  or body_font = 'inter'
  or accent_font = 'inter'
  or heading_weight = 600
  or heading_tracking = -0.02
  or surface_treatment = 'elevated'
  or button_shape = 'rounded'
  or media_shape = 'rounded'
  or nav_style = 'solid'
  or menu_style = 'cards'
  or featured_style = 'cards'
  or hours_style = 'calendar';
