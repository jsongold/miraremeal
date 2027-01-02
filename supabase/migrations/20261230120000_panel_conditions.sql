-- The cuisine of items, for the search panel.

-- Japanese or Western. null if neither, or not decided yet
alter table menus add column cuisine text check (cuisine in ('japanese', 'western'));
