-- A day of an order can hold the same dish more than once. The place within the meal joins the key.
-- The rest of the key stays, so existing rows cannot conflict and older code keeps working.
alter table proposal_lines
  drop constraint proposal_lines_pkey,
  add primary key (proposal_id, eat_date, meal_time, offer_id, position);
