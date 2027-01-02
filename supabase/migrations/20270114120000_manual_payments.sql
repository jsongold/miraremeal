-- Until real payments exist, the operator records money that was received outside the app, by order number (M7).
create table manual_payments (
  order_id uuid primary key references orders (id),
  method text not null check (method in ('cash', 'transfer')),
  recorded_by uuid not null references profiles (id),
  recorded_at timestamptz not null default now()
);
alter table manual_payments enable row level security;
