-- 操作パネルの8つの条件。料理の系統を商品に足し、パネルに出す条件を設定で持つ。

-- 和食か洋食か。どちらでもないか、まだ分けていない商品は null
alter table menus add column cuisine text check (cuisine in ('japanese', 'western'));

-- これまでの提案は、できたてを、登録した受け取り方だけで探していた
update proposals set conditions = '{"method": "registered"}' || conditions;

-- これまでの検索は、できたてだけを探していた
update chat_messages set payload = jsonb_set(payload, '{conditions}',
  '{"maxEffort": "none", "priorities": [], "method": "any"}' || (payload -> 'conditions'))
where kind in ('request', 'items');

-- fields は最初から見せる条件、moreFields は開いて選ぶ条件。budgets の単位は円
insert into settings (key, value) values ('panel', '{
  "fields": ["days", "budget", "priorities", "effort"],
  "moreFields": ["kind", "goal", "method"],
  "kinds": ["any", "meat", "fish", "vegetable", "japanese", "western"],
  "budgets": {
    "plan": {"min": 2000, "max": 10000, "step": 500},
    "items": {"min": 200, "max": 1200, "step": 100}
  }
}');
