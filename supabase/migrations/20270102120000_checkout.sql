-- Delivery addresses, one per member. Never sent to generative AI or outside services (SE-04)
create table delivery_addresses (
  user_id uuid primary key references profiles (id) on delete cascade,
  name text not null check (name <> ''),
  postal_code text not null check (postal_code ~ '^\d{7}$'),
  address text not null check (address <> ''),
  building text not null default '',
  phone text not null check (phone ~ '^0\d{9,10}$'),
  updated_at timestamptz not null default now()
);
alter table delivery_addresses enable row level security;

-- Terms shown in the order review. creditDays is how long credit from a resale can be used
insert into settings (key, value) values ('checkout', '{"creditDays": 90}');
