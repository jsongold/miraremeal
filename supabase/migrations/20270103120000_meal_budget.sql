-- The budget is now the highest price of one meal, without delivery. There is no weekly limit.
-- weekly_budget stays and is still written (price x meals), because older code reads it.
-- meal_budget may be null or out of date when older code wrote the row. The app then derives it from weekly_budget.

alter table preferences add column meal_budget integer check (meal_budget > 0);

update preferences set meal_budget = least(2000, greatest(400,
  ceil(weekly_budget::numeric / greatest(1, cardinality(lunch_days) + cardinality(dinner_days)) / 100) * 100));

-- Only adds keys, so older code reads the newest rows as before
insert into settings (key, value)
select key, jsonb_set(value, '{budgets,meal}', '{"min": 400, "max": 2000, "step": 100}')
from settings where key = 'panel' order by effective_from desc, id desc limit 1;

insert into settings (key, value)
select key, jsonb_set(value, '{initial,mealBudget}', '900')
from settings where key = 'preferences' order by effective_from desc, id desc limit 1;
