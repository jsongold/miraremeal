-- Where a shop is, to find the ones near the person. Unknown for shops that have not told it
alter table providers
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  add constraint providers_place check ((latitude is null) = (longitude is null));
