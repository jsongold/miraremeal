-- The lists and settings that the app needs to run, in every database. Load it after the migrations, which only change tables.
-- Running it again adds what is missing and changes nothing else. Sample shops and dishes are in scripts/.
--   psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -f supabase/data.sql

-- The list after the April 2026 revision (9 required and 20 recommended items)
insert into allergens (id, name, name_translations, required, sort) values
  ('shrimp', 'えび', '{"en": "Shrimp"}', true, 1),
  ('crab', 'かに', '{"en": "Crab"}', true, 2),
  ('walnut', 'くるみ', '{"en": "Walnut"}', true, 3),
  ('wheat', '小麦', '{"en": "Wheat"}', true, 4),
  ('buckwheat', 'そば', '{"en": "Buckwheat"}', true, 5),
  ('egg', '卵', '{"en": "Egg"}', true, 6),
  ('milk', '乳', '{"en": "Milk"}', true, 7),
  ('peanut', '落花生', '{"en": "Peanut"}', true, 8),
  ('cashew', 'カシューナッツ', '{"en": "Cashew"}', true, 9),
  ('almond', 'アーモンド', '{"en": "Almond"}', false, 10),
  ('abalone', 'あわび', '{"en": "Abalone"}', false, 11),
  ('squid', 'いか', '{"en": "Squid"}', false, 12),
  ('salmon_roe', 'いくら', '{"en": "Salmon roe"}', false, 13),
  ('orange', 'オレンジ', '{"en": "Orange"}', false, 14),
  ('kiwi', 'キウイフルーツ', '{"en": "Kiwi"}', false, 15),
  ('beef', '牛肉', '{"en": "Beef"}', false, 16),
  ('sesame', 'ごま', '{"en": "Sesame"}', false, 17),
  ('salmon', 'さけ', '{"en": "Salmon"}', false, 18),
  ('mackerel', 'さば', '{"en": "Mackerel"}', false, 19),
  ('soy', '大豆', '{"en": "Soy"}', false, 20),
  ('chicken', '鶏肉', '{"en": "Chicken"}', false, 21),
  ('banana', 'バナナ', '{"en": "Banana"}', false, 22),
  ('pistachio', 'ピスタチオ', '{"en": "Pistachio"}', false, 23),
  ('pork', '豚肉', '{"en": "Pork"}', false, 24),
  ('macadamia', 'マカダミアナッツ', '{"en": "Macadamia"}', false, 25),
  ('peach', 'もも', '{"en": "Peach"}', false, 26),
  ('yam', 'やまいも', '{"en": "Yam"}', false, 27),
  ('apple', 'りんご', '{"en": "Apple"}', false, 28),
  ('gelatin', 'ゼラチン', '{"en": "Gelatin"}', false, 29)
on conflict (id) do nothing;

insert into efforts (id, rank, name, name_translations) values
  ('none', 0, 'そのまま食べる', '{"en": "Ready to eat"}'),
  ('heat', 1, '温めるだけ', '{"en": "Just reheat"}'),
  ('cook', 2, '加熱もする', '{"en": "Cook at home"}')
on conflict (id) do nothing;

insert into levels (id, effort, name, name_translations, description, description_translations) values
  (1, 'cook', '下ごしらえ', '{"en": "Prepped"}',
    '味付けまで済んだ食材です。家で焼いて仕上げます。', '{"en": "Seasoned ingredients. Cook them at home to finish."}'),
  (2, 'heat', '単品', '{"en": "Single dish"}',
    '調理済みの料理です。温めて組み合わせます。', '{"en": "Cooked dishes. Reheat and combine them."}'),
  (3, 'heat', 'セット', '{"en": "Set"}',
    '主菜と副菜が入っています。温めるだけです。', '{"en": "A main and sides together. Just reheat."}'),
  (4, 'none', 'できたて', '{"en": "Freshly made"}',
    'お店が当日に作ります。そのまま食べられます。', '{"en": "Made by the shop on the day. Ready to eat."}')
on conflict (id) do nothing;

insert into dish_roles (id, name, name_translations) values
  ('main', '主菜', '{"en": "Main"}'),
  ('side', '副菜', '{"en": "Side"}'),
  ('staple', '主食', '{"en": "Staple"}'),
  ('set', '1食分', '{"en": "Full meal"}')
on conflict (id) do nothing;

insert into storages (id, name, name_translations) values
  ('ambient', '常温', '{"en": "Room temperature"}'),
  ('chilled', '冷蔵', '{"en": "Refrigerated"}'),
  ('frozen', '冷凍', '{"en": "Frozen"}')
on conflict (id) do nothing;

-- Settings. A key that already has a value keeps it
insert into settings (key, value)
select key, value::jsonb from (values
  ('mode', '"standard"'),
  ('mode:standard', '{"registration": "first-order", "planning": "standard"}'),
  ('planning:standard', '{
    "weights": {"kind": 30, "nutrition": 20, "history": 10, "novelty": 10, "tradeoff": 30},
    "normalWeight": 2, "priorityWeight": 3,
    "shortlist": 10, "maxPriceRatio": 1.5, "maxProviders": 3, "maxFrozen": 5, "minReasonPoints": 3
  }'),
  ('preferences', '{
    "budgets": [3500, 4500, 6000, 8000],
    "initial": {
      "lunchDays": [0, 1, 2, 3, 4], "dinnerDays": [], "weeklyBudget": 4500, "mealBudget": 900, "maxEffort": "heat",
      "priorities": [], "excludedAllergens": [], "nutritionGoal": "balance", "freshMethod": "pickup",
      "suggestionsEnabled": false
    }
  }'),
  ('panel', '{
    "fields": ["days", "budget", "priorities", "effort"],
    "moreFields": ["kind", "goal", "method"],
    "kinds": ["any", "meat", "fish", "vegetable", "japanese", "western"],
    "budgets": {
      "plan": {"min": 2000, "max": 10000, "step": 500},
      "items": {"min": 200, "max": 1200, "step": 100},
      "meal": {"min": 400, "max": 2000, "step": 100}
    }
  }'),
  ('search', '{
    "days": 14,
    "prices": [300, 500, 800],
    "minutes": [0, 5, 10],
    "kcals": [300, 500, 700],
    "proteins": [10, 20, 30],
    "salts": [1, 2, 3]
  }'),
  ('checkout', '{"creditDays": 90}')
) as initial (key, value)
where not exists (select from settings s where s.key = initial.key);
