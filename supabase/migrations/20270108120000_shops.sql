-- People who run a shop, their second login step, and dishes that are still being written.

create table provider_members (
  user_id uuid primary key references profiles (id) on delete cascade,
  provider_id uuid not null references providers (id),
  created_at timestamptz not null default now()
);
create index provider_members_provider on provider_members (provider_id);
alter table provider_members enable row level security;

-- One authenticator app per person. secret is encrypted. last_step stops a code from being used twice
create table second_factors (
  user_id uuid primary key references profiles (id) on delete cascade,
  secret text not null,
  confirmed_at timestamptz,
  last_step bigint not null default 0,
  failures integer not null default 0,
  locked_until timestamptz
);
alter table second_factors enable row level security;

alter table providers add column invoice_number text check (invoice_number ~ '^T\d{13}$');

-- A draft can lack anything but its name
alter table menus
  alter column kind drop not null, alter column price drop not null, alter column kcal drop not null,
  alter column protein drop not null, alter column fat drop not null, alter column carbs drop not null,
  alter column salt drop not null, alter column ingredients drop not null, alter column level drop not null,
  alter column role drop not null, alter column storage_id drop not null,
  alter column nutrition_basis set default 'estimated', alter column allergens set default '{}',
  add column grams integer check (grams > 0),
  -- The most servings to sell in a day. null for older dishes, which are only limited by each offer
  add column daily_count integer check (daily_count >= 0),
  -- The nutrition values that were measured. The others are estimates (FR-22)
  add column measured text[] not null default '{}'
    check (measured <@ array['kcal', 'protein', 'fat', 'carbs', 'salt']),
  -- When the shop confirmed the allergens. An empty list without this means nobody has checked
  add column allergens_confirmed_at timestamptz,
  add constraint menus_complete check (status = 'draft' or num_nulls(
    kind, price, kcal, protein, fat, carbs, salt, ingredients, level, role, storage_id) = 0);
create index menus_provider on menus (provider_id);

-- Pictures uploaded by shops, already made smaller in the browser
create table photos (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references providers (id),
  type text not null check (type in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null check (octet_length(bytes) <= 1000000),
  created_at timestamptz not null default now()
);
alter table photos enable row level security;

-- Every change of a dish. Changes confirmed together share batch_id and are undone together
create table menu_changes (
  id bigint generated always as identity primary key,
  batch_id uuid not null,
  menu_id uuid not null references menus (id),
  before jsonb not null,
  after jsonb not null,
  source text not null check (source in ('form', 'chat', 'undo')),
  changed_by uuid not null references profiles (id),
  changed_at timestamptz not null default now()
);
create index menu_changes_batch on menu_changes (batch_id);
create trigger menu_changes_append_only before update or delete on menu_changes
  for each row execute function reject_change();
alter table menu_changes enable row level security;
