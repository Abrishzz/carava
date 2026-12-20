-- 0003_seed_reference_data.sql
-- Reference categories and platform settings matching the demo marketplace.

insert into public.categories (id, name, description, icon, sort_order) values
  ('trades', 'Skilled trades', 'Trusted hands for repairs, building, and home projects.', 'hammer', 1),
  ('household', 'Household services', 'Reliable support for a happier, easier home.', 'home', 2),
  ('transport', 'Transport & delivery', 'Get there, or get it delivered, with ease.', 'truck', 3),
  ('construction', 'Construction & labor', 'Skilled and dependable teams for every site.', 'building', 4),
  ('professional', 'Professional & digital', 'Creative, technical, and business expertise.', 'briefcase', 5),
  ('hospitality', 'Business & hospitality', 'Great people who make every guest feel welcome.', 'coffee', 6)
on conflict (id) do nothing;

insert into public.categories (id, name, parent_id, sort_order)
select
  p.id || '-' || trim(both '-' from lower(regexp_replace(s.name, '[^a-zA-Z0-9]+', '-', 'g'))),
  s.name,
  p.id,
  s.ord
from (values
  ('trades', 'Electricians', 1), ('trades', 'Plumbers', 2), ('trades', 'Mechanics', 3),
  ('trades', 'Carpenters', 4), ('trades', 'Painters', 5), ('trades', 'Welders', 6), ('trades', 'Technicians', 7),
  ('household', 'Cleaners', 1), ('household', 'Cooks', 2), ('household', 'Babysitters', 3),
  ('household', 'Gardeners', 4), ('household', 'Laundry workers', 5), ('household', 'Housekeepers', 6),
  ('transport', 'Drivers', 1), ('transport', 'Motorcycle riders', 2), ('transport', 'Delivery workers', 3), ('transport', 'Movers', 4),
  ('construction', 'Loaders', 1), ('construction', 'Construction workers', 2), ('construction', 'General laborers', 3), ('construction', 'Helpers', 4),
  ('professional', 'Graphic designers', 1), ('professional', 'Photographers', 2), ('professional', 'Tutors', 3),
  ('professional', 'Translators', 4), ('professional', 'Accountants', 5), ('professional', 'IT technicians', 6),
  ('hospitality', 'Waiters', 1), ('hospitality', 'Shop assistants', 2), ('hospitality', 'Receptionists', 3),
  ('hospitality', 'Hotel workers', 4), ('hospitality', 'Security guards', 5)
) as s(parent, name, ord)
join public.categories p on p.id = s.parent
on conflict (id) do nothing;

insert into public.platform_settings (key, value) values
  ('commission', '{"rate": 0.10}'::jsonb),
  ('featured_listing_price', '{"amount_minor": 50000, "currency": "ETB"}'::jsonb)
on conflict (key) do nothing;
