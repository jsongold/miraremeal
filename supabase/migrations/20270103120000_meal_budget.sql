-- The budget is now the highest price of one meal, without delivery. There is no weekly limit.
-- weekly_budget stays and is still written (price x meals), because older code reads it.
-- meal_budget may be null or out of date when older code wrote the row. The app then derives it from weekly_budget.

alter table preferences add column meal_budget integer check (meal_budget > 0);
