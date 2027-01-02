-- Makes someone an operator. Add two, because money moved by hand needs a second person. See docs/trial.md
--   psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -v email=... -f scripts/add-operator.sql
insert into profiles (email, role) values (lower(:'email'), 'operator') on conflict (email) do update set role = 'operator';
