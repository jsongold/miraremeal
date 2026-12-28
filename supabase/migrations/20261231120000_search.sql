-- Search で絞り込める条件。days は、今日から何日先までの食事をさがすか
insert into settings (key, value) values
  ('search', '{
    "days": 14,
    "prices": [300, 500, 800],
    "minutes": [0, 5, 10],
    "kcals": [300, 500, 700],
    "proteins": [10, 20, 30],
    "salts": [1, 2, 3]
  }');
