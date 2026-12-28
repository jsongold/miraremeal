-- 保存した商品。料理で覚え、受け取る日は献立に入れるときに決める。在庫と価格は確保しない
create table saved_items (
  user_id uuid not null references profiles (id) on delete cascade,
  menu_id uuid not null references menus (id),
  created_at timestamptz not null default now(),
  primary key (user_id, menu_id)
);
alter table saved_items enable row level security;

-- 受取権。商品1品につき1件。決済ができるまで、作る処理はない
create table rights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id),
  offer_id uuid not null references offers (id),
  eat_date date not null,
  meal_time text not null check (meal_time in ('lunch', 'dinner')),
  status text not null default 'valid'
    check (status in ('valid', 'shipped', 'on_sale', 'received', 'sold', 'expired', 'refunded')),
  -- 注文したときの商品名、価格、アレルゲン、期限など。お店が商品を変えても変えない（CG-04）
  item jsonb not null,
  created_at timestamptz not null default now()
);
create index rights_user_date on rights (user_id, eat_date);
alter table rights enable row level security;

create trigger rights_item_fixed before update of item, offer_id on rights
  for each row execute function reject_change();
