-- Sample data. Every shop, dish, price and nutrition value is made up.

insert into areas (id, name, name_translations) values
  ('sample', '見本エリア', '{"en": "Sample area"}');

insert into providers (id, name, area_id, address, contact, status) values
  ('10000000-0000-4000-8000-000000000001', 'まるやま食堂', 'sample', '見本町1-1', 'maruyama@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000002', '惣菜ひなた', 'sample', '見本町2-2', 'hinata@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000003', '北町キッチン', 'sample', '見本町3-3', 'kitamachi@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000004', '菜園デリ', 'sample', '見本町4-4', 'saien@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000005', 'あおば食品', 'sample', '見本町5-5', 'aoba@example.com', 'approved');

-- Runs the first shop. Log in with this address to open /shop
insert into profiles (id, email, role) values ('40000000-0000-4000-8000-000000000001', 'shop@example.com', 'provider');
-- Two operators, because money moved by hand needs a second person. They open /operator
insert into profiles (id, email, role) values
  ('50000000-0000-4000-8000-000000000001', 'operator1@example.com', 'operator'),
  ('50000000-0000-4000-8000-000000000002', 'operator2@example.com', 'operator');
insert into provider_members (user_id, provider_id) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');

insert into shipping_fees (provider_id, area_id, fee) values
  ('10000000-0000-4000-8000-000000000001', 'sample', 300),
  ('10000000-0000-4000-8000-000000000002', 'sample', 350),
  ('10000000-0000-4000-8000-000000000004', 'sample', 300),
  ('10000000-0000-4000-8000-000000000005', 'sample', 400);

-- Fresh (Level 4)
insert into menus (level, role, id, provider_id, name, name_translations, kind, price, image, kcal, protein, fat, carbs, salt,
  nutrition_basis, ingredients, allergens, storage_id, status) values
  (4, 'set', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '鶏と根菜の黒酢弁当', '{"en": "Black vinegar chicken bento"}', 'meat', 800, '/meals/kurozu.svg', 520, 34, 12, 68, 2.1, 'estimated', '米、鶏肉、れんこん、にんじん、卵、黒酢', '{wheat,soy,chicken,sesame,egg}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '豆腐ハンバーグ弁当', '{"en": "Tofu hamburger steak bento"}', 'vegetable', 780, '/meals/tofu.svg', 480, 26, 15, 60, 2.0, 'estimated', '米、豆腐、玉ねぎ、パン粉、ひじき', '{wheat,egg,milk,soy}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'さばの塩焼き弁当', '{"en": "Grilled mackerel bento"}', 'fish', 900, '/meals/saba.svg', 610, 30, 24, 66, 2.6, 'estimated', '米、さば、大根、ほうれん草', '{wheat,mackerel,soy}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', '鮭と雑穀ごはん弁当', '{"en": "Salmon and mixed grain bento"}', 'fish', 880, '/meals/sake.svg', 540, 31, 16, 65, 2.2, 'estimated', '雑穀米、さけ、ブロッコリー、かぼちゃ', '{wheat,salmon,soy}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', 'そぼろ三色弁当', '{"en": "Three-color soboro bento"}', 'meat', 750, '/meals/soboro.svg', 560, 27, 18, 72, 2.3, 'estimated', '米、鶏ひき肉、卵、さやいんげん', '{egg,wheat,soy,chicken}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000003', 'えびとブロッコリーの塩炒め弁当', '{"en": "Shrimp and broccoli bento"}', 'fish', 860, '/meals/ebi.svg', 470, 29, 11, 62, 2.4, 'estimated', '米、えび、ブロッコリー、卵', '{shrimp,egg,soy}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000004', '彩り野菜のビビンバ弁当', '{"en": "Vegetable bibimbap bento"}', 'vegetable', 820, '/meals/bibimbap.svg', 530, 21, 17, 74, 2.0, 'estimated', '米、もやし、ほうれん草、にんじん、大豆ミート、ごま', '{wheat,soy,sesame}', 'chilled', 'published'),
  (4, 'set', '20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000004', '豚しゃぶと雑穀のサラダ弁当', '{"en": "Pork shabu salad bento"}', 'meat', 850, '/meals/butashabu.svg', 500, 32, 17, 55, 1.8, 'estimated', '雑穀米、豚肉、レタス、トマト、紫玉ねぎ', '{wheat,soy,pork,sesame}', 'chilled', 'published');

-- Prepped, single dishes and sets (Levels 1 to 3)
insert into menus (level, role, id, provider_id, name, name_translations, kind, price, image, kcal, protein, fat, carbs, salt,
  nutrition_basis, ingredients, allergens, storage_id, date_type, home_minutes, needs_cooking, cooking_steps,
  cooking_steps_translations, status) values
  (1, 'main', '20000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000005', '鶏の塩こうじ漬け', '{"en": "Salted koji chicken"}', 'meat', 380, '/meals/shiokoji.svg', 190, 33, 4, 5, 1.5, 'estimated', '鶏肉、塩こうじ', '{soy,chicken}', 'chilled', 'use_by', 12, true, '{袋から出し、油をひいたフライパンに並べる,中火で両面を焼く,ふたをして、弱火で中まで火を通す}', '{"en": ["Take it out of the bag and place it in an oiled pan", "Cook both sides over medium heat", "Cover and cook through over low heat"]}', 'published'),
  (1, 'main', '20000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000005', '銀だらの西京漬け', '{"en": "Miso-marinated black cod"}', 'fish', 980, '/meals/saikyo.svg', 240, 15, 17, 6, 1.7, 'estimated', '銀だら、白みそ', '{soy}', 'frozen', 'best_before', 15, true, '{袋から出し、油をひいたフライパンに並べる,中火で両面を焼く,ふたをして、弱火で中まで火を通す}', '{"en": ["Take it out of the bag and place it in an oiled pan", "Cook both sides over medium heat", "Cover and cook through over low heat"]}', 'published'),
  (2, 'main', '20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000002', 'さばの味噌煮', '{"en": "Mackerel simmered in miso"}', 'fish', 420, '/meals/misoni.svg', 280, 19, 17, 12, 1.6, 'estimated', 'さば、みそ、しょうが', '{wheat,mackerel,soy}', 'chilled', 'use_by', 5, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (2, 'main', '20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000002', '鶏の照り焼き', '{"en": "Teriyaki chicken"}', 'meat', 440, '/meals/teriyaki.svg', 300, 24, 17, 12, 1.8, 'estimated', '鶏肉、しょうゆ、ごま', '{wheat,soy,chicken,sesame}', 'chilled', 'use_by', 5, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (2, 'side', '20000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000002', '五目ひじき煮', '{"en": "Simmered hijiki"}', 'vegetable', 180, '/meals/hijiki.svg', 90, 4, 3, 12, 0.9, 'estimated', 'ひじき、にんじん、大豆、しょうゆ', '{wheat,soy}', 'chilled', 'use_by', 3, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (2, 'side', '20000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000002', 'ブロッコリーと豆', '{"en": "Broccoli and beans"}', 'vegetable', 240, '/meals/mame.svg', 110, 7, 5, 10, 0.5, 'estimated', 'ブロッコリー、大豆、ごま', '{soy,sesame}', 'chilled', 'use_by', 3, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (2, 'staple', '20000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000002', '雑穀ごはん', '{"en": "Mixed grain rice"}', 'vegetable', 140, '/meals/zakkoku.svg', 230, 4, 1, 51, 0, 'estimated', '米、もちきび、もちあわ', '{}', 'ambient', 'best_before', 2, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (3, 'set', '20000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000005', '白身魚のトマト煮', '{"en": "White fish in tomato sauce"}', 'fish', 680, '/meals/tomato.svg', 430, 28, 13, 50, 2.1, 'estimated', '白身魚、トマト、じゃがいも、チーズ', '{wheat,milk}', 'frozen', 'best_before', 6, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published'),
  (3, 'set', '20000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000005', '鶏つくねと根菜', '{"en": "Chicken meatballs and root vegetables"}', 'meat', 700, '/meals/tsukune.svg', 460, 27, 16, 52, 2.3, 'estimated', '鶏ひき肉、卵、れんこん、ごぼう', '{wheat,egg,soy,chicken}', 'frozen', 'best_before', 6, false, '{袋の表示どおりに、電子レンジで温める}', '{"en": ["Reheat in the microwave as shown on the bag"]}', 'published');

insert into deadline_rules (provider_id, item, minutes, effective_from)
select id, item, minutes, '2026-01-01T00:00:00Z' from providers,
  (values ('pickup_window', 180), ('consume_by', 300)) as r (item, minutes);
insert into deadline_rules (provider_id, item, days_before, at_time, effective_from)
select id, 'order_cutoff', 3, '18:00', '2026-01-01T00:00:00Z' from providers;

-- Levels 1 to 3 arrive on Sunday evening. They keep 5 to 6 days chilled, 30 days frozen or 60 days at room temperature
insert into deadline_rules (provider_id, menu_id, item, minutes, effective_from)
select provider_id, id, 'pickup_window', 120, '2026-01-01T00:00:00Z'::timestamptz from menus where level < 4
union all
select provider_id, id, 'consume_by',
  60 * 24 * case storage_id when 'frozen' then 30 when 'ambient' then 60 else case level when 1 then 5 else 6 end end,
  '2026-01-01T00:00:00Z' from menus where level < 4;

-- For 5 weeks from today, fresh meals are offered every day for lunch (11:00) and dinner (17:00). Shops without a fee do not deliver
insert into offers (menu_id, method, pickup_start, capacity)
select m.id, r.method, (d.day::date + t.at) at time zone 'Asia/Tokyo', 20
from menus m
join (values ('pickup'), ('delivery')) as r (method)
  on r.method = 'pickup' or m.provider_id in (select provider_id from shipping_fees),
  generate_series((now() at time zone 'Asia/Tokyo')::date,
    (now() at time zone 'Asia/Tokyo')::date + 34, interval '1 day') as d (day),
  (values (time '11:00'), (time '17:00')) as t (at)
where m.level = 4;

insert into offers (menu_id, method, pickup_start, capacity)
select m.id, 'delivery', (d.day::date + time '18:00') at time zone 'Asia/Tokyo', 50
from menus m,
  generate_series((now() at time zone 'Asia/Tokyo')::date,
    (now() at time zone 'Asia/Tokyo')::date + 34, interval '1 day') as d (day)
where m.level < 4 and extract(isodow from d.day) = 7;

-- Cuisine. The bibimbap and the salted shrimp stir-fry are neither Japanese nor Western, so they get none
update menus set cuisine = 'western' where name in ('白身魚のトマト煮', '豆腐ハンバーグ弁当');
update menus set cuisine = 'japanese' where cuisine is null
  and name not in ('彩り野菜のビビンバ弁当', 'えびとブロッコリーの塩炒め弁当');

-- The same as the deadline rules above, so that shops can edit it on the dish
update menus m set consume_hours = r.minutes / 60
  from menus n cross join lateral current_deadline_rule(n.provider_id, n.id, 'consume_by') r where n.id = m.id;

-- Resale is on for the sample data only
insert into settings (key, value) values ('resale', '{"enabled": true}');

-- So that they can be removed again with the batch API
update providers set is_sample = true;
