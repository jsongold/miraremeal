-- Shops made up for trying things out. Only these can be removed, together with everything that belongs to them.
alter table providers add column is_sample boolean not null default false;
update providers set is_sample = true where id::text like '10000000-0000-4000-8000-%';
