-- Items of four levels, users before signup, and settings for the rules.

-- Users before signup ------------------------------------------------------

-- email is empty until the person signs up, and is then filled in on the same row
alter table profiles alter column email drop not null;

-- Item categories ----------------------------------------------------------

-- Work at home. A larger rank means more work
create table efforts (
  id text primary key,
  rank smallint not null unique,
  name text not null,
  name_translations jsonb not null default '{}'
);

-- Processing level, not a ranking of quality. The UI shows the name, never the number
create table levels (
  id smallint primary key,
  effort text not null references efforts (id),
  name text not null,
  name_translations jsonb not null default '{}',
  description text not null,
  description_translations jsonb not null default '{}'
);

-- Role within a meal. A set is a full meal by itself
create table dish_roles (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}'
);

create table storages (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}'
);

-- Items --------------------------------------------------------------------

drop view offer_details;

alter table menus
  add column level smallint references levels (id),
  add column role text references dish_roles (id),
  add column storage_id text references storages (id),
  add column home_minutes smallint not null default 0 check (home_minutes >= 0),
  add column needs_cooking boolean not null default false,
  add column cooking_steps text[] not null default '{}',
  -- In the form {"en": ["...", "..."]}
  add column cooking_steps_translations jsonb not null default '{}',
  add column date_type text not null default 'use_by' check (date_type in ('use_by', 'best_before')),
  -- Items that need cooking cannot be published without cooking steps
  add constraint menus_cooking_steps
    check (status <> 'published' or not needs_cooking or cardinality(cooking_steps) > 0);

alter table menus
  alter column level set not null,
  alter column role set not null,
  alter column storage_id set not null,
  drop column storage;

-- Receiving method. For delivery, pickup_start is when it starts to arrive
alter table offers
  add column method text not null default 'pickup' check (method in ('pickup', 'delivery')),
  drop constraint offers_menu_id_pickup_start_key,
  add unique (menu_id, method, pickup_start);

-- Fee per delivery from a shop to an area (yen)
create table shipping_fees (
  provider_id uuid not null references providers (id),
  area_id text not null references areas (id),
  fee integer not null check (fee >= 0),
  primary key (provider_id, area_id)
);

-- Offers with their deadlines. The deadline rules are the same as before (TL-02, TL-03)
create view offer_details with (security_invoker = true) as
select d.*
from (
  select
    o.id,
    o.menu_id,
    o.method,
    o.pickup_start,
    o.pickup_start + make_interval(mins => pw.minutes) as pickup_end,
    o.pickup_start + make_interval(mins => cb.minutes) as consume_by,
    ((o.pickup_start at time zone 'Asia/Tokyo')::date - oc.days_before + oc.at_time)
      at time zone 'Asia/Tokyo' as order_deadline,
    (o.pickup_start at time zone 'Asia/Tokyo')::date as pickup_date,
    case when extract(hour from o.pickup_start at time zone 'Asia/Tokyo') < 15
      then 'lunch' else 'dinner' end as meal_time,
    o.capacity as remaining,
    m.level, m.role, l.effort, m.home_minutes, m.needs_cooking, m.storage_id, m.date_type,
    m.name, m.name_translations, m.kind, m.price, m.image, m.kcal,
    m.protein::float8 as protein, m.fat::float8 as fat,
    m.carbs::float8 as carbs, m.salt::float8 as salt,
    m.nutrition_basis, m.ingredients, m.allergens,
    p.id as provider_id, p.name as provider_name, p.area_id,
    p.address as provider_address, p.contact as provider_contact
  from offers o
  join menus m on m.id = o.menu_id and m.status = 'published'
  join levels l on l.id = m.level
  join providers p on p.id = m.provider_id and p.status = 'approved'
  cross join lateral current_deadline_rule(p.id, m.id, 'pickup_window') pw
  cross join lateral current_deadline_rule(p.id, m.id, 'consume_by') cb
  cross join lateral current_deadline_rule(p.id, m.id, 'order_cutoff') oc
  where o.status = 'open'
) d
where d.pickup_end <= d.consume_by;

-- Preferences --------------------------------------------------------------

alter table preferences
  -- Upper limit for work at home. Rows from before are not checked, because efforts is filled only after the migrations
  add column max_effort text not null default 'heat',
  add foreign key (max_effort) references efforts (id) not valid,
  -- What to prioritize. Anything not listed is normal
  add column priorities text[] not null default '{}'
    check (priorities <@ array['price', 'quality', 'ease']),
  -- How to receive fresh meals (Level 4)
  add column fresh_method text not null default 'pickup' check (fresh_method in ('pickup', 'delivery'));

-- Settings -----------------------------------------------------------------

-- Which rules to use and the choices to show. Changes add a new row instead of overwriting.
-- A Mode is a set of strategies. 'mode' holds the name of the current Mode, 'mode:<name>' its contents
create table settings (
  id bigint generated always as identity primary key,
  key text not null,
  value jsonb not null,
  effective_from timestamptz not null default now(),
  changed_by uuid references profiles (id),
  changed_at timestamptz not null default now()
);
create index settings_lookup on settings (key, effective_from desc, id desc);
create trigger settings_append_only before update or delete on settings
  for each row execute function reject_change();

-- The public Supabase API cannot read or write any table
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
