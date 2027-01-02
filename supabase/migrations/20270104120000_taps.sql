-- What the person tapped in Plan: liked and avoided dishes, types, less or more fat, the cards already passed,
-- and whether the allergens were answered. Only adds a column, so older code keeps working.
alter table preferences add column taps jsonb not null default '{}';
