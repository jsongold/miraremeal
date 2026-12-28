-- The first MiraReMeal schema.
-- Uses only standard PostgreSQL features, so that it can move to GCP or AWS later.
-- Times are stored in UTC (timestamptz) and only dates are computed in Japan time. Amounts are whole yen.
-- Tables for orders, pickup, resale and the ledger are added when their screens are built.

-- Basic lists --------------------------------------------------------------

-- name is in Japanese. name_translations looks like {"en": "..."}, and name is shown for missing languages.
create table areas (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}'
);

create table allergens (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}',
  required boolean not null,
  sort integer not null
);

-- Members ------------------------------------------------------------------

create table profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  role text not null default 'buyer' check (role in ('buyer', 'provider', 'operator')),
  created_at timestamptz not null default now()
);

-- Day of the week: 0 is Monday, 6 is Sunday
create table preferences (
  user_id uuid primary key references profiles (id) on delete cascade,
  area_id text not null references areas (id),
  lunch_days smallint[] not null check (lunch_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  dinner_days smallint[] not null check (dinner_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  weekly_budget integer not null check (weekly_budget > 0),
  excluded_allergens text[] not null default '{}',
  nutrition_goal text not null default 'balance'
    check (nutrition_goal in ('balance', 'protein', 'salt', 'kcal')),
  suggestions_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  check (cardinality(lunch_days) + cardinality(dinner_days) > 0)
);

-- Shops and items ----------------------------------------------------------

create table providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area_id text not null references areas (id),
  address text not null,
  contact text not null,
  status text not null default 'applied'
    check (status in ('applied', 'approved', 'returned', 'suspended')),
  created_at timestamptz not null default now()
);

create table menus (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references providers (id),
  name text not null,
  name_translations jsonb not null default '{}',
  kind text not null check (kind in ('meat', 'fish', 'vegetable')),
  price integer not null check (price > 0),
  image text,
  kcal integer not null check (kcal >= 0),
  protein numeric(5, 1) not null check (protein >= 0),
  fat numeric(5, 1) not null check (fat >= 0),
  carbs numeric(5, 1) not null check (carbs >= 0),
  salt numeric(4, 1) not null check (salt >= 0),
  nutrition_basis text not null check (nutrition_basis in ('measured', 'estimated')),
  ingredients text not null,
  allergens text[] not null,
  storage text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'stopped')),
  created_at timestamptz not null default now()
);

-- Deadlines per shop and menu (TL-01). An empty menu_id is the shop's default.
-- Changes add a new row instead of overwriting.
--   pickup_window: from the start of pickup to its end (minutes)
--   consume_by:    from the start of pickup to the use-by time (minutes)
--   order_cutoff:  how many days before pickup, and at what time (days_before and at_time)
create table deadline_rules (
  id bigint generated always as identity primary key,
  provider_id uuid not null references providers (id),
  menu_id uuid references menus (id),
  item text not null check (item in ('pickup_window', 'consume_by', 'order_cutoff')),
  minutes integer check (minutes > 0),
  days_before integer check (days_before >= 0),
  at_time time,
  effective_from timestamptz not null default now(),
  changed_by uuid references profiles (id),
  changed_at timestamptz not null default now(),
  check (
    case
      when item = 'order_cutoff'
        then minutes is null and days_before is not null and at_time is not null
      else minutes is not null and days_before is null and at_time is null
    end
  )
);
create index deadline_rules_lookup on deadline_rules (provider_id, item, effective_from desc);

create table offers (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references menus (id),
  pickup_start timestamptz not null,
  capacity integer not null check (capacity >= 0),
  status text not null default 'open' check (status in ('open', 'stopped')),
  created_at timestamptz not null default now(),
  unique (menu_id, pickup_start)
);
create index offers_pickup_start on offers (pickup_start);

-- Proposals and chat -------------------------------------------------------

-- Every edit of a proposal adds a version under the same group_id. Only the latest version can be ordered.
create table proposals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  version integer not null check (version > 0),
  user_id uuid not null references profiles (id) on delete cascade,
  source text not null check (source in ('suggestion', 'panel')),
  week_start date not null,
  conditions jsonb not null,
  status text not null default 'proposed'
    check (status in ('proposed', 'superseded', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (group_id, version)
);
-- One weekly suggestion per user and week
create unique index proposals_one_suggestion_per_week
  on proposals (user_id, week_start) where source = 'suggestion' and version = 1;
create unique index proposals_one_current_version
  on proposals (group_id) where status <> 'superseded';

create table proposal_lines (
  proposal_id uuid not null references proposals (id) on delete cascade,
  offer_id uuid not null references offers (id),
  price integer not null,
  score numeric(5, 1) not null,
  reason text check (reason in ('kind', 'nutrition')),
  primary key (proposal_id, offer_id)
);

-- Only text the user wrote is stored. System text is made from the payload in the chosen language.
create table chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null
    check (kind in ('text', 'request', 'guide', 'proposal', 'items', 'no-result')),
  body text check ((kind = 'text') = (body is not null)),
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index chat_messages_user on chat_messages (user_id, id);

-- Rules --------------------------------------------------------------------

create function reject_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name;
end $$;

create trigger deadline_rules_append_only before update or delete on deadline_rules
  for each row execute function reject_change();

-- Offers with their deadlines ----------------------------------------------

create function current_deadline_rule(p_provider uuid, p_menu uuid, p_item text)
returns setof deadline_rules language sql stable as $$
  select * from deadline_rules
  where provider_id = p_provider
    and (menu_id = p_menu or menu_id is null)
    and item = p_item
    and effective_from <= now()
  order by (menu_id is null), effective_from desc, id desc
  limit 1
$$;

-- Items with any deadline missing are left out (TL-02).
-- So are items whose pickup would end after the use-by time (TL-03).
create view offer_details with (security_invoker = true) as
select d.*
from (
  select
    o.id,
    o.menu_id,
    o.pickup_start,
    o.pickup_start + make_interval(mins => pw.minutes) as pickup_end,
    o.pickup_start + make_interval(mins => cb.minutes) as consume_by,
    ((o.pickup_start at time zone 'Asia/Tokyo')::date - oc.days_before + oc.at_time)
      at time zone 'Asia/Tokyo' as order_deadline,
    (o.pickup_start at time zone 'Asia/Tokyo')::date as pickup_date,
    case when extract(hour from o.pickup_start at time zone 'Asia/Tokyo') < 15
      then 'lunch' else 'dinner' end as meal_time,
    o.capacity as remaining,
    m.name, m.name_translations, m.kind, m.price, m.image, m.kcal,
    m.protein::float8 as protein, m.fat::float8 as fat,
    m.carbs::float8 as carbs, m.salt::float8 as salt,
    m.nutrition_basis, m.ingredients, m.allergens, m.storage,
    p.id as provider_id, p.name as provider_name, p.area_id,
    p.address as provider_address, p.contact as provider_contact
  from offers o
  join menus m on m.id = o.menu_id and m.status = 'published'
  join providers p on p.id = m.provider_id and p.status = 'approved'
  cross join lateral current_deadline_rule(p.id, m.id, 'pickup_window') pw
  cross join lateral current_deadline_rule(p.id, m.id, 'consume_by') cb
  cross join lateral current_deadline_rule(p.id, m.id, 'order_cutoff') oc
  where o.status = 'open'
) d
where d.pickup_end <= d.consume_by;

-- The public Supabase API cannot read or write any table.
-- The app server connects as the table owner, so it is not affected.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Initial values -----------------------------------------------------------

-- The list after the April 2026 revision (9 required and 20 recommended items)
insert into allergens (id, name, name_translations, required, sort) values
  ('shrimp', 'えび', '{"en": "Shrimp"}', true, 1),
  ('crab', 'かに', '{"en": "Crab"}', true, 2),
  ('walnut', 'くるみ', '{"en": "Walnut"}', true, 3),
  ('wheat', '小麦', '{"en": "Wheat"}', true, 4),
  ('buckwheat', 'そば', '{"en": "Buckwheat"}', true, 5),
  ('egg', '卵', '{"en": "Egg"}', true, 6),
  ('milk', '乳', '{"en": "Milk"}', true, 7),
  ('peanut', '落花生', '{"en": "Peanut"}', true, 8),
  ('cashew', 'カシューナッツ', '{"en": "Cashew"}', true, 9),
  ('almond', 'アーモンド', '{"en": "Almond"}', false, 10),
  ('abalone', 'あわび', '{"en": "Abalone"}', false, 11),
  ('squid', 'いか', '{"en": "Squid"}', false, 12),
  ('salmon_roe', 'いくら', '{"en": "Salmon roe"}', false, 13),
  ('orange', 'オレンジ', '{"en": "Orange"}', false, 14),
  ('kiwi', 'キウイフルーツ', '{"en": "Kiwi"}', false, 15),
  ('beef', '牛肉', '{"en": "Beef"}', false, 16),
  ('sesame', 'ごま', '{"en": "Sesame"}', false, 17),
  ('salmon', 'さけ', '{"en": "Salmon"}', false, 18),
  ('mackerel', 'さば', '{"en": "Mackerel"}', false, 19),
  ('soy', '大豆', '{"en": "Soy"}', false, 20),
  ('chicken', '鶏肉', '{"en": "Chicken"}', false, 21),
  ('banana', 'バナナ', '{"en": "Banana"}', false, 22),
  ('pistachio', 'ピスタチオ', '{"en": "Pistachio"}', false, 23),
  ('pork', '豚肉', '{"en": "Pork"}', false, 24),
  ('macadamia', 'マカダミアナッツ', '{"en": "Macadamia"}', false, 25),
  ('peach', 'もも', '{"en": "Peach"}', false, 26),
  ('yam', 'やまいも', '{"en": "Yam"}', false, 27),
  ('apple', 'りんご', '{"en": "Apple"}', false, 28),
  ('gelatin', 'ゼラチン', '{"en": "Gelatin"}', false, 29);
