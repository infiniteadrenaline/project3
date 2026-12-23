-- Bring the Sugar People tenant onto the Explora222 reference palette and type.
-- Each field is changed only when it still has the platform's shipped default;
-- deliberate owner customizations are preserved.
update restaurants
set
  primary_color = case when primary_color = '#b99a5d' then '#111109' else primary_color end,
  background_color = case when background_color = '#fbf8f1' then '#0A0A08' else background_color end,
  button_color = case when button_color = '#b99a5d' then '#C9A84C' else button_color end,
  surface_color = case when surface_color is null then '#1A1A15' else surface_color end,
  text_color = case when text_color is null then '#F0E8D5' else text_color end,
  border_color = case when border_color is null then '#2E2E26' else border_color end,
  secondary_color = case when secondary_color is null then '#242418' else secondary_color end,
  body_font = case when body_font = 'dm-sans' then 'cormorant' else body_font end,
  accent_font = case when accent_font = 'dm-sans' then 'montserrat' else accent_font end,
  heading_weight = case when heading_weight = 500 then 700 else heading_weight end,
  heading_tracking = case when heading_tracking = -0.045 then 0 else heading_tracking end,
  surface_treatment = case when surface_treatment = 'outlined' then 'flat' else surface_treatment end,
  menu_style = case when menu_style = 'editorial' then 'cards' else menu_style end,
  featured_style = case when featured_style = 'spotlight' then 'cards' else featured_style end,
  hours_style = case when hours_style = 'calendar' then 'list' else hours_style end
where slug = 'sugar-people';
