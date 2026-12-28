-- Saved items. Saved by menu, and the day is chosen when adding to a plan. Does not reserve stock or prices
create table saved_items (
  user_id uuid not null references profiles (id) on delete cascade,
  menu_id uuid not null references menus (id),
  created_at timestamptz not null default now(),
  primary key (user_id, menu_id)
);
alter table saved_items enable row level security;

-- Rights to receive dishes, one per dish. Nothing creates them until payments exist
create table rights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id),
  offer_id uuid not null references offers (id),
  eat_date date not null,
  meal_time text not null check (meal_time in ('lunch', 'dinner')),
  status text not null default 'valid'
    check (status in ('valid', 'shipped', 'on_sale', 'received', 'sold', 'expired', 'refunded')),
  -- Name, price, allergens, deadlines and so on when ordered. Stays the same even if the shop changes the item (CG-04)
  item jsonb not null,
  created_at timestamptz not null default now()
);
create index rights_user_date on rights (user_id, eat_date);
alter table rights enable row level security;

create trigger rights_item_fixed before update of item, offer_id on rights
  for each row execute function reject_change();
