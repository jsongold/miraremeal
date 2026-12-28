-- Filters for Search. days is how many days ahead of today to look for meals
insert into settings (key, value) values
  ('search', '{
    "days": 14,
    "prices": [300, 500, 800],
    "minutes": [0, 5, 10],
    "kcals": [300, 500, 700],
    "proteins": [10, 20, 30],
    "salts": [1, 2, 3]
  }');
