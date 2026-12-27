-- MiraReMeal の最初のスキーマ。
-- あとで GCP や AWS に移せるように、標準の PostgreSQL の機能だけを使う。
-- 時刻は UTC（timestamptz）で保存し、日付の計算だけ日本時間で行う。金額は円の整数。
-- 注文、受取、リセール、台帳の表は、その画面を作る段階で足す。

-- 基本の一覧 --------------------------------------------------------------

-- name は日本語。name_translations は {"en": "..."} の形で、ない言語では name を出す。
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

-- 会員 ------------------------------------------------------------------

create table profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  role text not null default 'buyer' check (role in ('buyer', 'provider', 'operator')),
  created_at timestamptz not null default now()
);

-- 曜日は 0 が月曜、6 が日曜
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

-- お店と商品 --------------------------------------------------------------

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

-- お店ごと、メニューごとの期限（TL-01）。menu_id が空ならお店の標準。
-- 変更は上書きせず、新しい行を足す。
--   pickup_window: 受取開始から受取期限まで（minutes）
--   consume_by:    受取開始から消費期限まで（minutes）
--   order_cutoff:  受取日の何日前の何時か（days_before と at_time）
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

-- 提案とチャット -----------------------------------------------------------

-- 同じ提案を直すたびに version を増やし、group_id でまとめる。注文できるのは最新の版だけ。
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
-- 週1回のおすすめは、利用者と週ごとに1つだけ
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

-- 文章を保存するのは、利用者が書いたものだけ。システムの文章は、payload から、選んだ言語で作る。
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

-- 守る条件 ----------------------------------------------------------------

create function reject_change() returns trigger language plpgsql as $$
begin
  raise exception '% は追記だけできます', tg_table_name;
end $$;

create trigger deadline_rules_append_only before update or delete on deadline_rules
  for each row execute function reject_change();

-- 期限を計算した提供枠 -------------------------------------------------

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

-- 期限が1つでも決まっていない商品は出てこない（TL-02）。
-- 受取期限が消費期限を過ぎる設定の商品も出てこない（TL-03）。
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

-- Supabase の公開 API からは、どの表も読み書きさせない。
-- アプリのサーバーは表の所有者として接続するので、影響を受けない。
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 初期値 ------------------------------------------------------------------

-- 2026年4月の改正後の一覧（表示義務9品目、推奨20品目）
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
