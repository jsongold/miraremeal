-- Orders, payments and the ledger. The payment service is behind an interface (src/lib/payments), and is a mock for now.

-- An ordered plan is done, and no longer the one that is being put together
alter table proposals drop constraint proposals_status_check,
  add constraint proposals_status_check check (status in ('proposed', 'superseded', 'dismissed', 'ordered'));

create table orders (
  id uuid primary key default gen_random_uuid(),
  -- The only name of an order that shops and operators see. They never see the name of the buyer
  number text not null unique check (number ~ '^[A-Z2-9]{6}$'),
  user_id uuid not null references profiles (id),
  proposal_id uuid references proposals (id),
  -- As it was when ordered. null if everything is picked up
  address jsonb,
  subtotal integer not null check (subtotal >= 0),
  shipping integer not null check (shipping >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index orders_user on orders (user_id, created_at desc);
-- Pressing twice never makes a second order
create unique index orders_once on orders (proposal_id) where status <> 'failed';

create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id),
  -- The ID at the payment service
  reference text not null unique,
  amount integer not null check (amount >= 0),
  status text not null check (status in ('pending', 'succeeded', 'failed')),
  created_at timestamptz not null default now()
);
create index payments_order on payments (order_id);

-- Every movement of money, in pairs that add up to 0. What is owed to a shop is negative
create table ledger (
  id bigint generated always as identity primary key,
  entry_id uuid not null,
  kind text not null check (kind in ('payment', 'refund', 'payout', 'resale', 'adjustment')),
  account text not null check (account in ('service', 'shop', 'platform', 'credit')),
  provider_id uuid references providers (id),
  user_id uuid references profiles (id),
  order_id uuid references orders (id),
  right_id uuid references rights (id),
  amount integer not null,
  note text,
  created_at timestamptz not null default now(),
  check ((account = 'shop') = (provider_id is not null)),
  check ((account = 'credit') = (user_id is not null))
);
create index ledger_provider on ledger (provider_id, created_at);
create index ledger_order on ledger (order_id);
create trigger ledger_append_only before update or delete on ledger
  for each row execute function reject_change();

create function check_ledger() returns trigger language plpgsql as $$
begin
  if (select sum(amount) from ledger where entry_id = new.entry_id) <> 0 then
    raise exception 'ledger entry % does not add up to 0', new.entry_id;
  end if;
  return null;
end $$;
create constraint trigger ledger_adds_up after insert on ledger
  deferrable initially deferred for each row execute function check_ledger();

-- A right is pending while it waits for the payment. Its stock is kept until held_until
alter table rights
  add column order_id uuid references orders (id),
  add column held_until timestamptz,
  drop constraint rights_status_check,
  add constraint rights_status_check
    check (status in ('pending', 'valid', 'shipped', 'on_sale', 'received', 'sold', 'expired', 'refunded'));
create index rights_order on rights (order_id);

-- When the shop last looked at its orders
alter table provider_members add column orders_seen_at timestamptz not null default now();

alter table orders enable row level security;
alter table payments enable row level security;
alter table ledger enable row level security;

-- The rights that take stock. The view is the same as before except for these
create view taken_rights with (security_invoker = true) as
  select id, offer_id from rights
  where status not in ('sold', 'refunded') and (held_until is null or held_until > now());
drop view offer_details;
create view offer_details with (security_invoker = true) as
select d.*
from (
  select
    o.id,
    o.menu_id,
    o.method,
    o.pickup_start,
    o.pickup_start + make_interval(mins => coalesce(pl.window_minutes, pw.minutes)) as pickup_end,
    o.pickup_start + make_interval(mins => coalesce(m.consume_hours * 60, cb.minutes)) as consume_by,
    (t.at::date - coalesce(pl.cutoff_days, oc.days_before) + coalesce(pl.cutoff_time, oc.at_time))
      at time zone 'Asia/Tokyo' as order_deadline,
    t.at::date as pickup_date,
    case when extract(hour from t.at) < 15 then 'lunch' else 'dinner' end as meal_time,
    -- Counted here and not in a function, which would be slow for every row of a search
    greatest(0, least(
      o.capacity - (select count(*) from taken_rights r where r.offer_id = o.id),
      case when m.daily_count is not null then m.daily_count - (
        select count(*) from offers s join taken_rights r on r.offer_id = s.id
        where s.menu_id = m.id and s.pickup_start >= t.at::date::timestamp at time zone 'Asia/Tokyo'
          and s.pickup_start < (t.at::date + 1)::timestamp at time zone 'Asia/Tokyo') end
    ))::integer as remaining,
    m.level, m.role, l.effort, m.home_minutes, m.needs_cooking, m.storage_id, m.date_type,
    m.name, m.name_translations, m.kind, m.price, m.image, m.kcal,
    m.protein::float8 as protein, m.fat::float8 as fat,
    m.carbs::float8 as carbs, m.salt::float8 as salt,
    m.nutrition_basis, m.ingredients, m.allergens,
    -- An empty list is only "none" once the shop has confirmed it
    cardinality(m.allergens) > 0 or m.allergens_confirmed_at is not null as allergens_known,
    p.id as provider_id, p.name as provider_name, p.area_id,
    coalesce(pl.place, p.address) as provider_address, p.contact as provider_contact
  from offers o
  cross join lateral (select o.pickup_start at time zone 'Asia/Tokyo' as at) t
  join menus m on m.id = o.menu_id and m.status = 'published'
  join levels l on l.id = m.level
  join providers p on p.id = m.provider_id and p.status = 'approved'
  left join plans pl on pl.id = o.plan_id
  left join lateral current_deadline_rule(p.id, m.id, 'pickup_window') pw on true
  left join lateral current_deadline_rule(p.id, m.id, 'consume_by') cb on true
  left join lateral current_deadline_rule(p.id, m.id, 'order_cutoff') oc on true
  where o.status = 'open'
    and not exists (select from closures c where c.provider_id = p.id and t.at::date between c.from_date and c.to_date)
    and (o.plan_id is null or (
      pl.status = 'active' and pl.method = o.method and t.at::time = pl.start_time
      and extract(isodow from t.at)::smallint - 1 = any(pl.weekdays)
      and (pl.temperature is null or pl.temperature = m.storage_id)
      and exists (select from plan_menus x where x.plan_id = pl.id and x.menu_id = m.id)))
) d
where d.pickup_end <= d.consume_by and d.order_deadline is not null;
