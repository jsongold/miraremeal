-- Made-up products for local testing. Never run this on a production database.
-- Needs the migrations. Only adds rows, so it can run on a database with or without scripts/seed.sql, and again later to
-- extend the offers to 5 weeks from that day. IDs 1 to 17 are the dishes of seed.sql.

insert into areas (id, name, name_translations) values
  ('sample', '見本エリア', '{"en": "Sample area"}')
on conflict do nothing;

insert into providers (id, name, area_id, address, contact, status) values
  ('10000000-0000-4000-8000-000000000001', 'まるやま食堂', 'sample', '見本町1-1', 'maruyama@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000002', '惣菜ひなた', 'sample', '見本町2-2', 'hinata@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000003', '北町キッチン', 'sample', '見本町3-3', 'kitamachi@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000004', '菜園デリ', 'sample', '見本町4-4', 'saien@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000005', 'あおば食品', 'sample', '見本町5-5', 'aoba@example.com', 'approved')
on conflict do nothing;

-- Made-up places around Tokyo Station
update providers set latitude = place.latitude, longitude = place.longitude from (values
  ('10000000-0000-4000-8000-000000000001'::uuid, 35.6840, 139.7700),
  ('10000000-0000-4000-8000-000000000002', 35.6790, 139.7640),
  ('10000000-0000-4000-8000-000000000003', 35.6905, 139.7655),
  ('10000000-0000-4000-8000-000000000004', 35.6700, 139.7720),
  ('10000000-0000-4000-8000-000000000005', 35.6650, 139.7550)
) as place (id, latitude, longitude) where providers.id = place.id and providers.latitude is null;

insert into shipping_fees (provider_id, area_id, fee) values
  ('10000000-0000-4000-8000-000000000001', 'sample', 300),
  ('10000000-0000-4000-8000-000000000002', 'sample', 350),
  ('10000000-0000-4000-8000-000000000004', 'sample', 300),
  ('10000000-0000-4000-8000-000000000005', 'sample', 400)
on conflict do nothing;

insert into menus (id, provider_id, level, role, name, name_translations, kind, cuisine, price, image, kcal, protein, fat,
  carbs, salt, nutrition_basis, ingredients, allergens, storage_id, date_type, home_minutes, needs_cooking, cooking_steps,
  cooking_steps_translations, status)
select ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, ('10000000-0000-4000-8000-' || lpad(shop::text, 12, '0'))::uuid,
  level, role, name, jsonb_build_object('en', en), kind, cuisine, price, '/meals/' || image || '.svg', kcal, protein, fat,
  carbs, salt, 'estimated', ingredients, allergens::text[], storage, case storage when 'chilled' then 'use_by' else 'best_before' end,
  minutes, level = 1,
  case level when 1 then array['袋から出し、油をひいたフライパンに並べる', '中火で両面を焼く', 'ふたをして、弱火で中まで火を通す']
    when 4 then '{}' else array['袋の表示どおりに、電子レンジで温める'] end,
  case level when 1 then '{"en": ["Take it out of the bag and place it in an oiled pan", "Cook both sides over medium heat", "Cover and cook through over low heat"]}'
    when 4 then '{}' else '{"en": ["Reheat in the microwave as shown on the bag"]}' end::jsonb,
  'published'
from (values
  (1, 1, 4, 'set', '鶏と根菜の黒酢弁当', 'Black vinegar chicken bento', 'meat', 'japanese', 800, 'kurozu', 520, 34, 12, 68, 2.1, '米、鶏肉、れんこん、にんじん、卵、黒酢', '{wheat,soy,chicken,sesame,egg}', 'chilled', 0),
  (2, 1, 4, 'set', '豆腐ハンバーグ弁当', 'Tofu hamburger steak bento', 'vegetable', 'western', 780, 'tofu', 480, 26, 15, 60, 2.0, '米、豆腐、玉ねぎ、パン粉、ひじき', '{wheat,egg,milk,soy}', 'chilled', 0),
  (3, 2, 4, 'set', 'さばの塩焼き弁当', 'Grilled mackerel bento', 'fish', 'japanese', 900, 'saba', 610, 30, 24, 66, 2.6, '米、さば、大根、ほうれん草', '{wheat,mackerel,soy}', 'chilled', 0),
  (4, 2, 4, 'set', '鮭と雑穀ごはん弁当', 'Salmon and mixed grain bento', 'fish', 'japanese', 880, 'sake', 540, 31, 16, 65, 2.2, '雑穀米、さけ、ブロッコリー、かぼちゃ', '{wheat,salmon,soy}', 'chilled', 0),
  (5, 3, 4, 'set', 'そぼろ三色弁当', 'Three-color soboro bento', 'meat', 'japanese', 750, 'soboro', 560, 27, 18, 72, 2.3, '米、鶏ひき肉、卵、さやいんげん', '{egg,wheat,soy,chicken}', 'chilled', 0),
  (6, 3, 4, 'set', 'えびとブロッコリーの塩炒め弁当', 'Shrimp and broccoli bento', 'fish', null, 860, 'ebi', 470, 29, 11, 62, 2.4, '米、えび、ブロッコリー、卵', '{shrimp,egg,soy}', 'chilled', 0),
  (7, 4, 4, 'set', '彩り野菜のビビンバ弁当', 'Vegetable bibimbap bento', 'vegetable', null, 820, 'bibimbap', 530, 21, 17, 74, 2.0, '米、もやし、ほうれん草、にんじん、大豆ミート、ごま', '{wheat,soy,sesame}', 'chilled', 0),
  (8, 4, 4, 'set', '豚しゃぶと雑穀のサラダ弁当', 'Pork shabu salad bento', 'meat', 'japanese', 850, 'butashabu', 500, 32, 17, 55, 1.8, '雑穀米、豚肉、レタス、トマト、紫玉ねぎ', '{wheat,soy,pork,sesame}', 'chilled', 0),
  (9, 5, 1, 'main', '鶏の塩こうじ漬け', 'Salted koji chicken', 'meat', 'japanese', 380, 'shiokoji', 190, 33, 4, 5, 1.5, '鶏肉、塩こうじ', '{soy,chicken}', 'chilled', 12),
  (10, 5, 1, 'main', '銀だらの西京漬け', 'Miso-marinated black cod', 'fish', 'japanese', 980, 'saikyo', 240, 15, 17, 6, 1.7, '銀だら、白みそ', '{soy}', 'frozen', 15),
  (11, 2, 2, 'main', 'さばの味噌煮', 'Mackerel simmered in miso', 'fish', 'japanese', 420, 'misoni', 280, 19, 17, 12, 1.6, 'さば、みそ、しょうが', '{wheat,mackerel,soy}', 'chilled', 5),
  (12, 2, 2, 'main', '鶏の照り焼き', 'Teriyaki chicken', 'meat', 'japanese', 440, 'teriyaki', 300, 24, 17, 12, 1.8, '鶏肉、しょうゆ、ごま', '{wheat,soy,chicken,sesame}', 'chilled', 5),
  (13, 2, 2, 'side', '五目ひじき煮', 'Simmered hijiki', 'vegetable', 'japanese', 180, 'hijiki', 90, 4, 3, 12, 0.9, 'ひじき、にんじん、大豆、しょうゆ', '{wheat,soy}', 'chilled', 3),
  (14, 2, 2, 'side', 'ブロッコリーと豆', 'Broccoli and beans', 'vegetable', 'japanese', 240, 'mame', 110, 7, 5, 10, 0.5, 'ブロッコリー、大豆、ごま', '{soy,sesame}', 'chilled', 3),
  (15, 2, 2, 'staple', '雑穀ごはん', 'Mixed grain rice', 'vegetable', 'japanese', 140, 'zakkoku', 230, 4, 1, 51, 0.0, '米、もちきび、もちあわ', '{}', 'ambient', 2),
  (16, 5, 3, 'set', '白身魚のトマト煮', 'White fish in tomato sauce', 'fish', 'western', 680, 'tomato', 430, 28, 13, 50, 2.1, '白身魚、トマト、じゃがいも、チーズ', '{wheat,milk}', 'frozen', 6),
  (17, 5, 3, 'set', '鶏つくねと根菜', 'Chicken meatballs and root vegetables', 'meat', 'japanese', 700, 'tsukune', 460, 27, 16, 52, 2.3, '鶏ひき肉、卵、れんこん、ごぼう', '{wheat,egg,soy,chicken}', 'frozen', 6),
  (18, 5, 1, 'main', '豚の味噌漬け', 'Miso-marinated pork', 'meat', 'japanese', 460, 'shiokoji', 290, 24, 18, 8, 1.6, '豚肉、みそ、みりん', '{soy,pork}', 'chilled', 12),
  (19, 5, 1, 'main', '牛ハンバーグのたね', 'Beef hamburger patties', 'meat', 'western', 620, 'tofu', 340, 22, 24, 10, 1.3, '牛肉、玉ねぎ、パン粉、卵、牛乳', '{wheat,egg,milk,beef}', 'frozen', 15),
  (20, 5, 1, 'main', '和牛ももステーキ', 'Wagyu round steak', 'meat', 'western', 1800, 'shiokoji', 310, 28, 22, 1, 0.8, '牛肉、塩、こしょう', '{beef}', 'frozen', 10),
  (21, 2, 1, 'main', '鮭の塩こうじ漬け', 'Salted koji salmon', 'fish', 'japanese', 540, 'saikyo', 220, 23, 12, 5, 1.4, 'さけ、塩こうじ', '{salmon}', 'chilled', 12),
  (22, 5, 1, 'main', '白身魚のハーブマリネ', 'Herb-marinated white fish', 'fish', 'western', 480, 'saikyo', 160, 20, 8, 2, 1.0, '白身魚、オリーブ油、ハーブ、レモン', '{}', 'chilled', 10),
  (23, 5, 1, 'main', 'えびのガーリックバター', 'Garlic butter shrimp', 'fish', 'western', 880, 'ebi', 200, 20, 12, 4, 1.4, 'えび、バター、にんにく', '{shrimp,milk}', 'frozen', 8),
  (24, 4, 1, 'main', '厚揚げと野菜の味噌炒め', 'Fried tofu and vegetables in miso', 'vegetable', 'japanese', 420, 'bibimbap', 230, 14, 13, 14, 1.5, '厚揚げ、キャベツ、にんじん、みそ', '{soy}', 'chilled', 10),
  (25, 4, 1, 'main', '彩り野菜のハーブグリル', 'Herb-marinated vegetables to grill', 'vegetable', 'western', 360, 'mame', 140, 3, 9, 12, 0.7, 'ズッキーニ、パプリカ、玉ねぎ、オリーブ油', '{}', 'chilled', 10),
  (26, 2, 2, 'main', '豚の角煮', 'Braised pork belly', 'meat', 'japanese', 680, 'teriyaki', 440, 20, 34, 14, 2.0, '豚肉、しょうゆ、しょうが', '{wheat,soy,pork}', 'chilled', 5),
  (27, 5, 2, 'main', 'チキンのクリーム煮', 'Creamy chicken', 'meat', 'western', 560, 'tsukune', 300, 24, 18, 10, 1.4, '鶏肉、牛乳、玉ねぎ、小麦粉', '{wheat,milk,chicken}', 'frozen', 6),
  (28, 5, 2, 'main', '牛肉の赤ワイン煮', 'Beef braised in red wine', 'meat', 'western', 1280, 'teriyaki', 340, 27, 20, 12, 1.6, '牛肉、赤ワイン、玉ねぎ、トマト', '{beef}', 'chilled', 5),
  (29, 2, 2, 'main', 'ぶりの照り焼き', 'Teriyaki yellowtail', 'fish', 'japanese', 590, 'saikyo', 280, 21, 18, 9, 1.5, 'ぶり、しょうゆ、みりん', '{wheat,soy}', 'chilled', 5),
  (30, 5, 2, 'main', 'サーモンのレモンクリーム', 'Salmon in lemon cream', 'fish', 'western', 740, 'sake', 290, 22, 20, 6, 1.2, 'さけ、牛乳、バター、レモン', '{milk,salmon}', 'chilled', 5),
  (31, 5, 2, 'main', 'たらのオリーブ煮込み', 'Cod braised with olives', 'fish', 'western', 640, 'tomato', 190, 19, 9, 8, 1.3, 'たら、トマト、オリーブ', '{}', 'frozen', 6),
  (32, 4, 2, 'side', 'かぼちゃの含め煮', 'Simmered pumpkin', 'vegetable', 'japanese', 300, 'hijiki', 110, 2, 1, 24, 0.8, 'かぼちゃ、しょうゆ', '{wheat,soy}', 'chilled', 3),
  (33, 4, 2, 'side', 'ラタトゥイユ', 'Ratatouille', 'vegetable', 'western', 320, 'mame', 110, 2, 6, 11, 0.8, 'なす、トマト、ズッキーニ、オリーブ油', '{}', 'chilled', 3),
  (34, 4, 2, 'main', '豆とチーズのグラタン', 'Bean and cheese gratin', 'vegetable', 'western', 520, 'tofu', 290, 16, 15, 22, 1.5, '大豆、チーズ、牛乳、小麦粉', '{wheat,milk,soy}', 'frozen', 6),
  (35, 5, 3, 'set', '牛すき煮御膳', 'Beef sukiyaki meal', 'meat', 'japanese', 1200, 'teriyaki', 560, 28, 20, 66, 2.4, '米、牛肉、豆腐、ねぎ、しょうゆ', '{wheat,soy,beef}', 'frozen', 7),
  (36, 5, 3, 'set', '煮込みハンバーグプレート', 'Stewed hamburger plate', 'meat', 'western', 920, 'tofu', 550, 26, 24, 58, 2.3, '牛肉、豚肉、パン粉、卵、トマト、じゃがいも', '{wheat,egg,beef,pork}', 'frozen', 7),
  (37, 5, 3, 'set', '鶏のトマト煮プレート', 'Chicken in tomato sauce plate', 'meat', 'western', 760, 'tomato', 470, 30, 14, 55, 1.9, '米、鶏肉、トマト、玉ねぎ', '{chicken}', 'frozen', 6),
  (38, 2, 3, 'set', 'さばの味噌煮御膳', 'Mackerel in miso meal', 'fish', 'japanese', 780, 'misoni', 550, 26, 19, 68, 2.4, '米、さば、みそ、大根', '{mackerel,soy}', 'chilled', 5),
  (39, 5, 3, 'set', 'うなぎの蒲焼き御膳', 'Grilled eel meal', 'fish', 'japanese', 1780, 'saikyo', 610, 27, 24, 72, 2.5, '米、うなぎ、しょうゆ、みりん', '{wheat,soy}', 'frozen', 7),
  (40, 5, 3, 'set', 'シーフードドリア', 'Seafood doria', 'fish', 'western', 840, 'ebi', 520, 24, 19, 64, 2.2, '米、えび、いか、牛乳、チーズ、小麦粉', '{shrimp,squid,wheat,milk}', 'frozen', 7),
  (41, 4, 3, 'set', '豆腐と根菜の煮物御膳', 'Tofu and root vegetable meal', 'vegetable', 'japanese', 640, 'hijiki', 410, 17, 9, 65, 1.9, '米、豆腐、れんこん、にんじん、しょうゆ', '{wheat,soy}', 'chilled', 5),
  (42, 4, 3, 'set', '野菜とひよこ豆のカレー', 'Vegetable and chickpea curry', 'vegetable', 'western', 580, 'zakkoku', 470, 13, 12, 78, 2.0, '米、ひよこ豆、トマト、玉ねぎ、香辛料', '{}', 'ambient', 4),
  (43, 4, 3, 'set', 'ほうれん草のラザニア', 'Spinach lasagna', 'vegetable', 'western', 860, 'tomato', 480, 20, 21, 52, 2.1, '小麦粉、ほうれん草、チーズ、牛乳、卵', '{wheat,egg,milk}', 'frozen', 7),
  (44, 1, 4, 'set', '和牛すき焼き弁当', 'Wagyu sukiyaki bento', 'meat', 'japanese', 1600, 'kurozu', 650, 29, 26, 74, 2.6, '米、牛肉、卵、しょうゆ、ねぎ', '{wheat,egg,soy,beef}', 'chilled', 0),
  (45, 3, 4, 'set', '鶏のハーブグリル弁当', 'Herb grilled chicken bento', 'meat', 'western', 740, 'butashabu', 500, 33, 13, 62, 1.8, '米、鶏肉、トマト、ハーブ', '{chicken}', 'chilled', 0),
  (46, 1, 4, 'set', 'ビーフシチュー弁当', 'Beef stew bento', 'meat', 'western', 1180, 'tomato', 590, 27, 22, 70, 2.3, '米、牛肉、牛乳、小麦粉、にんじん', '{wheat,milk,beef}', 'chilled', 0),
  (47, 2, 4, 'set', '銀だらの西京焼き弁当', 'Miso-grilled black cod bento', 'fish', 'japanese', 1380, 'saikyo', 550, 24, 21, 66, 2.3, '米、銀だら、白みそ、ほうれん草', '{soy}', 'chilled', 0),
  (48, 4, 4, 'set', 'サーモンのムニエル弁当', 'Salmon meuniere bento', 'fish', 'western', 960, 'sake', 550, 28, 20, 64, 2.0, '米、さけ、バター、小麦粉、レモン', '{wheat,milk,salmon}', 'chilled', 0),
  (49, 3, 4, 'set', '白身魚のフライ弁当', 'Fried white fish bento', 'fish', 'western', 690, 'ebi', 590, 23, 22, 75, 2.2, '米、白身魚、パン粉、卵', '{wheat,egg}', 'chilled', 0),
  (50, 4, 4, 'set', '季節野菜の天ぷら弁当', 'Seasonal vegetable tempura bento', 'vegetable', 'japanese', 790, 'hijiki', 560, 12, 20, 82, 1.9, '米、かぼちゃ、なす、れんこん、小麦粉、卵', '{wheat,egg}', 'chilled', 0),
  (51, 4, 4, 'set', 'なすとトマトのパスタ弁当', 'Eggplant and tomato pasta bento', 'vegetable', 'western', 650, 'tomato', 490, 14, 13, 80, 2.0, 'パスタ、なす、トマト、オリーブ油', '{wheat}', 'chilled', 0),
  (52, 4, 4, 'set', 'ひよこ豆と雑穀のサラダ弁当', 'Chickpea and grain salad bento', 'vegetable', 'western', 620, 'zakkoku', 420, 15, 11, 66, 1.3, '雑穀米、ひよこ豆、トマト、レタス', '{}', 'chilled', 0)
) as d (n, shop, level, role, name, en, kind, cuisine, price, image, kcal, protein, fat, carbs, salt, ingredients, allergens, storage, minutes)
on conflict do nothing;

-- The shops and dishes above, by ID, so that other rows in the database are left alone
create temporary table sample_menus as select * from menus where id::text like '20000000-0000-4000-8000-%';

-- Deadlines, the same as in seed.sql
insert into deadline_rules (provider_id, menu_id, item, minutes, days_before, at_time, effective_from)
select r.*, '2026-01-01T00:00:00Z'::timestamptz from (
  select id as provider_id, null::uuid as menu_id, item, minutes, days_before, at_time from providers,
    (values ('pickup_window', 180, null::int, null::time), ('consume_by', 300, null, null), ('order_cutoff', null, 3, '18:00'))
      as s (item, minutes, days_before, at_time)
  where id::text like '10000000-0000-4000-8000-%'
  union all
  select provider_id, id, 'pickup_window', 120, null, null from sample_menus where level < 4
  union all
  select provider_id, id, 'consume_by',
    60 * 24 * case storage_id when 'frozen' then 30 when 'ambient' then 60 else case level when 1 then 5 else 6 end end,
    null, null from sample_menus where level < 4
) as r
where not exists (select from deadline_rules d
  where d.provider_id = r.provider_id and d.menu_id is not distinct from r.menu_id and d.item = r.item);

-- Offers, the same as in seed.sql: fresh meals daily for lunch and dinner, the rest delivered on Sunday evening
insert into offers (menu_id, method, pickup_start, capacity)
select m.id, r.method, (d.day::date + t.at) at time zone 'Asia/Tokyo', case when m.level = 4 then 20 else 50 end
from sample_menus m
join (values ('pickup'), ('delivery')) as r (method)
  on case when r.method = 'pickup' then m.level = 4 else m.provider_id in (select provider_id from shipping_fees) end
cross join generate_series((now() at time zone 'Asia/Tokyo')::date,
  (now() at time zone 'Asia/Tokyo')::date + 34, interval '1 day') as d (day)
join (values (time '11:00'), (time '17:00'), (time '18:00')) as t (at)
  on case when m.level = 4 then t.at < '18:00' else t.at = '18:00' and extract(isodow from d.day) = 7 end
on conflict do nothing;

drop table sample_menus;
