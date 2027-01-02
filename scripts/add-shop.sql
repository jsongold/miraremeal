-- Adds one real shop and the person who runs it. Running it again with the same member changes nothing.
-- The shop fills in the rest after logging in. See docs/trial.md
--   psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -v area=... -v area_name=... -v shop=... -v address=... -v contact=... -v member=... -f scripts/add-shop.sql
insert into areas (id, name) values (:'area', :'area_name') on conflict (id) do nothing;
insert into profiles (email, role) values (lower(:'member'), 'provider') on conflict (email) do nothing;
with shop as (
  insert into providers (name, area_id, address, contact, status)
  select :'shop', :'area', :'address', :'contact', 'approved'
  where not exists (select from provider_members m join profiles p on p.id = m.user_id where p.email = lower(:'member'))
  returning id)
insert into provider_members (user_id, provider_id) select p.id, shop.id from profiles p, shop where p.email = lower(:'member');
