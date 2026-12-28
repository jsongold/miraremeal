-- 見本のデータ。お店、料理、価格、栄養値はすべて架空。

insert into areas (id, name, name_translations) values
  ('sample', '見本エリア', '{"en": "Sample area"}');

insert into providers (id, name, area_id, address, contact, status) values
  ('10000000-0000-4000-8000-000000000001', 'まるやま食堂', 'sample', '見本町1-1', 'maruyama@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000002', '惣菜ひなた', 'sample', '見本町2-2', 'hinata@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000003', '北町キッチン', 'sample', '見本町3-3', 'kitamachi@example.com', 'approved'),
  ('10000000-0000-4000-8000-000000000004', '菜園デリ', 'sample', '見本町4-4', 'saien@example.com', 'approved');

insert into menus (id, provider_id, name, name_translations, kind, price, image, kcal, protein, fat, carbs, salt,
  nutrition_basis, ingredients, allergens, storage, status) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '鶏と根菜の黒酢弁当', '{"en": "Black vinegar chicken bento"}', 'meat', 800, '/meals/kurozu.svg', 520, 34, 12, 68, 2.1, 'estimated', '米、鶏肉、れんこん、にんじん、卵、黒酢', '{wheat,soy,chicken,sesame,egg}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '豆腐ハンバーグ弁当', '{"en": "Tofu hamburger steak bento"}', 'vegetable', 780, '/meals/tofu.svg', 480, 26, 15, 60, 2.0, 'estimated', '米、豆腐、玉ねぎ、パン粉、ひじき', '{wheat,egg,milk,soy}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'さばの塩焼き弁当', '{"en": "Grilled mackerel bento"}', 'fish', 900, '/meals/saba.svg', 610, 30, 24, 66, 2.6, 'estimated', '米、さば、大根、ほうれん草', '{wheat,mackerel,soy}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', '鮭と雑穀ごはん弁当', '{"en": "Salmon and mixed grain bento"}', 'fish', 880, '/meals/sake.svg', 540, 31, 16, 65, 2.2, 'estimated', '雑穀米、さけ、ブロッコリー、かぼちゃ', '{wheat,salmon,soy}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', 'そぼろ三色弁当', '{"en": "Three-color soboro bento"}', 'meat', 750, '/meals/soboro.svg', 560, 27, 18, 72, 2.3, 'estimated', '米、鶏ひき肉、卵、さやいんげん', '{egg,wheat,soy,chicken}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000003', 'えびとブロッコリーの塩炒め弁当', '{"en": "Shrimp and broccoli bento"}', 'fish', 860, '/meals/ebi.svg', 470, 29, 11, 62, 2.4, 'estimated', '米、えび、ブロッコリー、卵', '{shrimp,egg,soy}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000004', '彩り野菜のビビンバ弁当', '{"en": "Vegetable bibimbap bento"}', 'vegetable', 820, '/meals/bibimbap.svg', 530, 21, 17, 74, 2.0, 'estimated', '米、もやし、ほうれん草、にんじん、大豆ミート、ごま', '{wheat,soy,sesame}', '冷蔵', 'published'),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000004', '豚しゃぶと雑穀のサラダ弁当', '{"en": "Pork shabu salad bento"}', 'meat', 850, '/meals/butashabu.svg', 500, 32, 17, 55, 1.8, 'estimated', '雑穀米、豚肉、レタス、トマト、紫玉ねぎ', '{wheat,soy,pork,sesame}', '冷蔵', 'published');

insert into deadline_rules (provider_id, item, minutes, effective_from)
select id, item, minutes, '2026-01-01T00:00:00Z' from providers,
  (values ('pickup_window', 180), ('consume_by', 300)) as r (item, minutes);
insert into deadline_rules (provider_id, item, days_before, at_time, effective_from)
select id, 'order_cutoff', 3, '18:00', '2026-01-01T00:00:00Z' from providers;

-- 今日から5週間、昼（11:00）と夜（17:00）に全商品を出す
insert into offers (menu_id, pickup_start, capacity)
select m.id, (d.day::date + t.at) at time zone 'Asia/Tokyo', 20
from menus m,
  generate_series((now() at time zone 'Asia/Tokyo')::date,
    (now() at time zone 'Asia/Tokyo')::date + 34, interval '1 day') as d (day),
  (values (time '11:00'), (time '17:00')) as t (at);
