-- Meals made of several dishes. Each proposal version keeps its delivery fee, its changes and whether it is saved.

-- Proposals ----------------------------------------------------------------

alter table proposals
  -- Total delivery fees when proposed (yen)
  add column shipping integer not null default 0 check (shipping >= 0),
  -- When the user saved it. Does not reserve prices or stock. New versions inherit it
  add column saved_at timestamptz;

-- A meal is a day and a mealtime. The same dish can be used on several days
alter table proposal_lines
  add column eat_date date,
  add column meal_time text check (meal_time in ('lunch', 'dinner')),
  -- Order within the meal. 0 is the main or the full meal
  add column position smallint not null default 0 check (position >= 0);

-- Every meal so far is one bento eaten on the day it is received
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

-- Add the effort limit, priorities and receiving method to existing conditions
update proposals set conditions =
  '{"maxEffort": "none", "priorities": [], "freshMethod": "pickup"}' || conditions;

-- What users did to proposals and the result. Append-only
create table proposal_events (
  id bigint generated always as identity primary key,
  -- The version shown after the action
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

-- Settings -----------------------------------------------------------------

-- How plans are built. weights add up to 100. tradeoff is split into price, quality and ease
insert into settings (key, value) values
  ('mode:standard', '{"registration": "first-order", "planning": "standard"}'),
  ('planning:standard', '{
    "weights": {"kind": 30, "nutrition": 20, "history": 10, "novelty": 10, "tradeoff": 30},
    "normalWeight": 2, "priorityWeight": 3,
    "shortlist": 10, "maxPriceRatio": 1.5, "maxProviders": 3, "maxFrozen": 5, "minReasonPoints": 3
  }');
