-- 4つの Level の商品、登録前の利用者、決まりごとの設定。

-- 登録前の利用者 -------------------------------------------------------------

-- email が空の間は、まだ会員登録していない人。登録すると、同じ行に email が入る
alter table profiles alter column email drop not null;

-- 商品の分類 ---------------------------------------------------------------

-- 家でかける手間。rank が大きいほど手間がかかる
create table efforts (
  id text primary key,
  rank smallint not null unique,
  name text not null,
  name_translations jsonb not null default '{}'
);
insert into efforts (id, rank, name, name_translations) values
  ('none', 0, 'そのまま食べる', '{"en": "Ready to eat"}'),
  ('heat', 1, '温めるだけ', '{"en": "Just reheat"}'),
  ('cook', 2, '加熱もする', '{"en": "Cook at home"}');

-- 加工の段階。品質の順位ではない。画面には番号を出さず、名前で見せる
create table levels (
  id smallint primary key,
  effort text not null references efforts (id),
  name text not null,
  name_translations jsonb not null default '{}',
  description text not null,
  description_translations jsonb not null default '{}'
);
insert into levels (id, effort, name, name_translations, description, description_translations) values
  (1, 'cook', '下ごしらえ', '{"en": "Prepped"}',
    '味付けまで済んだ食材です。家で焼いて仕上げます。', '{"en": "Seasoned ingredients. Cook them at home to finish."}'),
  (2, 'heat', '単品', '{"en": "Single dish"}',
    '調理済みの料理です。温めて組み合わせます。', '{"en": "Cooked dishes. Reheat and combine them."}'),
  (3, 'heat', 'セット', '{"en": "Set"}',
    '主菜と副菜が入っています。温めるだけです。', '{"en": "A main and sides together. Just reheat."}'),
  (4, 'none', 'できたて', '{"en": "Freshly made"}',
    'お店が当日に作ります。そのまま食べられます。', '{"en": "Made by the shop on the day. Ready to eat."}');

-- 1食の中での役割。set は、それだけで1食になる品
create table dish_roles (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}'
);
insert into dish_roles (id, name, name_translations) values
  ('main', '主菜', '{"en": "Main"}'),
  ('side', '副菜', '{"en": "Side"}'),
  ('staple', '主食', '{"en": "Staple"}'),
  ('set', '1食分', '{"en": "Full meal"}');

create table storages (
  id text primary key,
  name text not null,
  name_translations jsonb not null default '{}'
);
insert into storages (id, name, name_translations) values
  ('ambient', '常温', '{"en": "Room temperature"}'),
  ('chilled', '冷蔵', '{"en": "Refrigerated"}'),
  ('frozen', '冷凍', '{"en": "Frozen"}');

-- 商品 ------------------------------------------------------------------

drop view offer_details;

alter table menus
  add column level smallint references levels (id),
  add column role text references dish_roles (id),
  add column storage_id text references storages (id),
  add column home_minutes smallint not null default 0 check (home_minutes >= 0),
  add column needs_cooking boolean not null default false,
  add column cooking_steps text[] not null default '{}',
  -- {"en": ["...", "..."]} の形
  add column cooking_steps_translations jsonb not null default '{}',
  add column date_type text not null default 'use_by' check (date_type in ('use_by', 'best_before')),
  -- 加熱が必要な品は、調理方法を書かないと公開できない
  add constraint menus_cooking_steps
    check (status <> 'published' or not needs_cooking or cardinality(cooking_steps) > 0);

-- これまでの商品は、すべて当日に作る弁当。保存方法が一覧にない商品があれば、ここで止まる
update menus m set level = 4, role = 'set',
  storage_id = (select s.id from storages s where s.name = m.storage);
alter table menus
  alter column level set not null,
  alter column role set not null,
  alter column storage_id set not null,
  drop column storage;

-- 受け取り方。delivery の pickup_start は、届き始める時刻
alter table offers
  add column method text not null default 'pickup' check (method in ('pickup', 'delivery')),
  drop constraint offers_menu_id_pickup_start_key,
  add unique (menu_id, method, pickup_start);

-- お店から地域への、配送1回分の送料（円）
create table shipping_fees (
  provider_id uuid not null references providers (id),
  area_id text not null references areas (id),
  fee integer not null check (fee >= 0),
  primary key (provider_id, area_id)
);

-- 期限を計算した提供枠。期限の決まりは、前と同じ（TL-02、TL-03）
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

-- 好み ------------------------------------------------------------------

alter table preferences
  -- 家でかける手間の上限
  add column max_effort text not null default 'heat' references efforts (id),
  -- 重視するもの。入っていないものは「ふつう」
  add column priorities text[] not null default '{}'
    check (priorities <@ array['price', 'quality', 'ease']),
  -- できたての食事（Level 4）の受け取り方
  add column fresh_method text not null default 'pickup' check (fresh_method in ('pickup', 'delivery'));

-- 設定 ------------------------------------------------------------------

-- 決まりごとの選び方と、画面に出す選択肢。変更は上書きせず、新しい行を足す。
-- Mode は、どの戦略を使うかの組。'mode' が今の Mode の名前、'mode:<名前>' がその中身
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

insert into settings (key, value) values
  ('mode', '"standard"'),
  ('mode:standard', '{"registration": "first-order"}'),
  ('preferences', '{
    "budgets": [3500, 4500, 6000, 8000],
    "initial": {
      "lunchDays": [0, 1, 2, 3, 4], "dinnerDays": [], "weeklyBudget": 4500, "maxEffort": "heat",
      "priorities": [], "excludedAllergens": [], "nutritionGoal": "balance", "freshMethod": "pickup",
      "suggestionsEnabled": false
    }
  }');

-- Supabase の公開 API からは、どの表も読み書きさせない
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
