-- When and how a shop hands over its dishes. Offers are made from plans, and a changed plan applies at once.
-- What is already ordered keeps its own copy (rights.item).

create table plans (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references providers (id),
  name text not null,
  method text not null check (method in ('pickup', 'delivery')),
  -- 0 is Monday, 6 is Sunday
  weekdays smallint[] not null check (cardinality(weekdays) > 0 and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_time time not null,
  window_minutes integer not null check (window_minutes between 15 and 720),
  cutoff_days integer not null check (cutoff_days between 0 and 14),
  cutoff_time time not null,
  -- Where to pick up. null is the address of the shop
  place text,
  -- How a delivery is kept on the way
  temperature text references storages (id),
  -- A deleted plan is kept, because orders point to its offers
  status text not null default 'active' check (status in ('active', 'stopped', 'deleted')),
  created_at timestamptz not null default now(),
  check ((method = 'delivery') = (temperature is not null)),
  check (method = 'pickup' or place is null),
  check (cutoff_days > 0 or cutoff_time < start_time)
);
create index plans_provider on plans (provider_id);

create table plan_menus (
  plan_id uuid not null references plans (id),
  menu_id uuid not null references menus (id),
  primary key (plan_id, menu_id)
);
create index plan_menus_menu on plan_menus (menu_id);

-- Days on which the whole shop is closed
create table closures (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references providers (id),
  from_date date not null,
  to_date date not null,
  check (from_date <= to_date)
);
create index closures_provider on closures (provider_id);

alter table plans enable row level security;
alter table plan_menus enable row level security;
alter table closures enable row level security;

alter table offers add column plan_id uuid references plans (id);
create index if not exists rights_offer on rights (offer_id);

-- How long a dish can be eaten, from when it can first be received
alter table menus add column consume_hours integer check (consume_hours > 0);
update menus m set consume_hours = r.minutes / 60
  from menus n cross join lateral current_deadline_rule(n.provider_id, n.id, 'consume_by') r
  where n.id = m.id and r.minutes >= 60;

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
      o.capacity - (select count(*) from rights r where r.offer_id = o.id and r.status not in ('sold', 'refunded')),
      case when m.daily_count is not null then m.daily_count - (
        select count(*) from offers s join rights r on r.offer_id = s.id and r.status not in ('sold', 'refunded')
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
