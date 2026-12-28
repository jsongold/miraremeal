-- Eight conditions in the search panel. Adds the cuisine to items and keeps the panel's conditions in settings.

-- Japanese or Western. null if neither, or not decided yet
alter table menus add column cuisine text check (cuisine in ('japanese', 'western'));

-- Proposals so far looked for fresh meals with the saved receiving method only
update proposals set conditions = '{"method": "registered"}' || conditions;

-- Searches so far looked for fresh meals only
update chat_messages set payload = jsonb_set(payload, '{conditions}',
  '{"maxEffort": "none", "priorities": [], "method": "any"}' || (payload -> 'conditions'))
where kind in ('request', 'items');

-- fields always show, moreFields are behind a toggle. budgets are in yen
insert into settings (key, value) values ('panel', '{
  "fields": ["days", "budget", "priorities", "effort"],
  "moreFields": ["kind", "goal", "method"],
  "kinds": ["any", "meat", "fish", "vegetable", "japanese", "western"],
  "budgets": {
    "plan": {"min": 2000, "max": 10000, "step": 500},
    "items": {"min": 200, "max": 1200, "step": 100}
  }
}');
