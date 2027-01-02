-- Handing over: a code for each dish that is picked up, and a record of every change of a right.

-- token is in the QR code and the shared link. number is for when it cannot be read, and is only valid on the day.
create table pickup_codes (
  right_id uuid primary key references rights (id) on delete cascade,
  provider_id uuid not null references providers (id),
  pickup_date date not null,
  token text not null unique,
  number text not null check (number ~ '^\d{4}$'),
  unique (provider_id, pickup_date, number)
);
alter table pickup_codes enable row level security;

create table right_events (
  id bigint generated always as identity primary key,
  right_id uuid not null references rights (id),
  from_status text not null,
  to_status text not null,
  reason text not null,
  -- null if the app did it by itself
  changed_by uuid references profiles (id),
  changed_at timestamptz not null default now()
);
create index right_events_right on right_events (right_id);
create trigger right_events_append_only before update or delete on right_events
  for each row execute function reject_change();
alter table right_events enable row level security;

-- Messages for a buyer that do not come from the state of the week
create table notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null,
  right_id uuid references rights (id),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index notices_user on notices (user_id, created_at desc);
alter table notices enable row level security;
