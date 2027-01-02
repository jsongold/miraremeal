-- When something goes wrong: questions to the operator, emergency stops, and money moved by hand.

create table inquiries (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references providers (id),
  asked_by uuid not null references profiles (id),
  kind text not null check (kind in ('quality', 'mistake', 'other')),
  order_number text,
  body text not null check (length(body) between 1 and 1000),
  reply text,
  replied_by uuid references profiles (id),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index inquiries_provider on inquiries (provider_id, created_at desc);

-- An emergency stop is kept after it is lifted (CG-03)
create table stops (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('area', 'provider', 'menu', 'agent')),
  -- The ID of what is stopped. 'all' for agent
  target text not null,
  reason text not null check (length(reason) between 1 and 500),
  stopped_by uuid not null references profiles (id),
  stopped_at timestamptz not null default now(),
  lifted_by uuid references profiles (id),
  lifted_at timestamptz
);
create unique index stops_active on stops (scope, target) where lifted_at is null;

-- Money moved by hand needs a reason and a second person
create table adjustments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('refund', 'shop')),
  -- refund: the dish to refund in full
  right_id uuid references rights (id),
  -- shop: what the shop gets, or pays back if negative
  provider_id uuid references providers (id),
  amount integer check (amount <> 0),
  reason text not null check (length(reason) between 1 and 500),
  asked_by uuid not null references profiles (id),
  asked_at timestamptz not null default now(),
  decided_by uuid references profiles (id),
  decided_at timestamptz,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  check ((kind = 'refund') = (right_id is not null)),
  check ((kind = 'shop') = (provider_id is not null and amount is not null)),
  check (status <> 'approved' or decided_by <> asked_by)
);
create unique index adjustments_refund on adjustments (right_id) where status = 'waiting';

-- The right that was first bought from the shop, for a right that came from a resale
alter table rights add column origin_id uuid references rights (id);

alter table inquiries enable row level security;
alter table stops enable row level security;
alter table adjustments enable row level security;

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
    and not exists (select from stops s where s.lifted_at is null and (s.scope, s.target) in
      (('area', p.area_id), ('provider', p.id::text), ('menu', m.id::text)))
    and not exists (select from closures c where c.provider_id = p.id and t.at::date between c.from_date and c.to_date)
    and (o.plan_id is null or (
      pl.status = 'active' and pl.method = o.method and t.at::time = pl.start_time
      and extract(isodow from t.at)::smallint - 1 = any(pl.weekdays)
      and (pl.temperature is null or pl.temperature = m.storage_id)
      and exists (select from plan_menus x where x.plan_id = pl.id and x.menu_id = m.id)))
) d
where d.pickup_end <= d.consume_by and d.order_deadline is not null;
