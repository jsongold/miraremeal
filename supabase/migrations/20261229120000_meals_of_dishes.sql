-- 複数の品で1食を組む。提案の版ごとに、送料、変えた内容、保存の状態を持つ。

-- 提案 ------------------------------------------------------------------

alter table proposals
  -- 提案したときの送料の合計（円）
  add column shipping integer not null default 0 check (shipping >= 0),
  -- 利用者が保存した日時。価格と在庫は確保しない。新しい版にも引き継ぐ
  add column saved_at timestamptz;

-- 1食は、食べる日と昼夜で決まる。同じ品を、別の日にも使える
alter table proposal_lines
  add column eat_date date,
  add column meal_time text check (meal_time in ('lunch', 'dinner')),
  -- 1食の中での並び。0 が主菜か、1食分の品
  add column position smallint not null default 0 check (position >= 0);

-- これまでの1食は、受け取った日に食べる弁当1つ
update proposal_lines l set
  eat_date = (o.pickup_start at time zone 'Asia/Tokyo')::date,
  meal_time = case when extract(hour from o.pickup_start at time zone 'Asia/Tokyo') < 15
    then 'lunch' else 'dinner' end
from offers o where o.id = l.offer_id;

alter table proposal_lines
  alter column eat_date set not null,
  alter column meal_time set not null,
  drop constraint proposal_lines_pkey,
  add primary key (proposal_id, eat_date, meal_time, offer_id),
  drop constraint proposal_lines_reason_check,
  add constraint proposal_lines_reason_check
    check (reason in ('kind', 'nutrition', 'price', 'quality', 'ease'));

-- これまでの条件に、手間の上限、重視するもの、受け取り方を足す
update proposals set conditions =
  '{"maxEffort": "none", "priorities": [], "freshMethod": "pickup"}' || conditions;

-- 提案に対して利用者がしたことと、その結果。追記だけできる
create table proposal_events (
  id bigint generated always as identity primary key,
  -- 操作のあとに見せている版
  proposal_id uuid not null references proposals (id) on delete cascade,
  action text not null
    check (action in ('price', 'quality', 'ease', 'edit', 'remove', 'save', 'unsave', 'dismiss')),
  result jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index proposal_events_proposal on proposal_events (proposal_id, id desc);
alter table proposal_events enable row level security;

create trigger proposal_events_append_only before update on proposal_events
  for each row execute function reject_change();

-- 設定 ------------------------------------------------------------------

-- 献立の組み方。weights の合計は100点。tradeoff は、価格、品質、手間に分ける
insert into settings (key, value) values
  ('mode:standard', '{"registration": "first-order", "planning": "standard"}'),
  ('planning:standard', '{
    "weights": {"kind": 30, "nutrition": 20, "history": 10, "novelty": 10, "tradeoff": 30},
    "normalWeight": 2, "priorityWeight": 3,
    "shortlist": 10, "maxPriceRatio": 1.5, "maxProviders": 3, "maxFrozen": 5, "minReasonPoints": 3
  }');
