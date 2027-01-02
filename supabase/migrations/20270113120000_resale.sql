-- Resale: a dish that someone cannot eat is offered to others. Its holder stays the same until another person has paid.

-- Whether a shop lets its dishes be resold, and until how many hours before they can be received
alter table providers
  add column resale_allowed boolean not null default true,
  add column resale_close_hours integer not null default 2 check (resale_close_hours between 0 and 72);

create table listings (
  id uuid primary key default gen_random_uuid(),
  right_id uuid not null references rights (id),
  price integer not null check (price > 0),
  closes_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'sold', 'withdrawn', 'unsold')),
  -- The order that is paying for it now
  held_by uuid references orders (id),
  held_until timestamptz,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create unique index listings_open on listings (right_id) where status = 'open';
alter table listings enable row level security;

-- The listing that an order buys. null for an order from shops
alter table orders add column listing_id uuid references listings (id);

-- Off until real payments exist (M7). The sample data turns it on
insert into settings (key, value) values ('resale', '{"enabled": false}');

-- A dish being resold is taken only once, also while the next person is paying
create or replace view taken_rights with (security_invoker = true) as
  select id, offer_id from rights
  where status not in ('sold', 'refunded') and (held_until is null or held_until > now())
    and not (status = 'pending' and origin_id is not null);
