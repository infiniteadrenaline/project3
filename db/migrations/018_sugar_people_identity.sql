-- The public tenant at /r/sugar-people is the Sugar People restaurant.
-- Keep the database's business name aligned with the storefront wordmark.
update restaurants
set name = 'Sugar People',
    logo_text = 'Sugar People'
where slug = 'sugar-people'
  and (name <> 'Sugar People' or logo_text is distinct from 'Sugar People');
