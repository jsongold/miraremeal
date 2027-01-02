-- How many servings of a dish wait for a day. At most one for each lunch and dinner of a week
alter table saved_items add column quantity integer not null default 1 check (quantity between 1 and 14);
