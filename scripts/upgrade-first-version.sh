#!/usr/bin/env bash
# Takes a database that still has the first version to the newest tables. Read docs/trial.md first.
# Deletes all shops, dishes, chats and meal plans, and keeps members and their preferences. If anything fails, nothing changes.
# Can be deleted once production is updated.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?is not set}"

sql=$(mktemp)
trap 'rm -f "$sql"' EXIT
{
  # No cascade, so this stops on a newer database, where orders refer to these tables
  echo 'truncate chat_messages, proposal_lines, proposals, offers, deadline_rules, menus, providers;'
  history=""
  for file in supabase/migrations/*.sql; do
    name=$(basename "$file" .sql)
    # The first one is already there, recorded under the time it was applied
    if [ "${name#*_}" = init ]; then
      history+="update supabase_migrations.schema_migrations set version = '${name%%_*}' where name = 'init';"
      continue
    fi
    cat "$file"
    echo
    history+="insert into supabase_migrations.schema_migrations (version, name) values ('${name%%_*}', '${name#*_}');"
  done
  cat supabase/data.sql
  # Supabase keeps a list of applied migrations. Without these rows it would apply them again
  echo "do \$\$ begin if to_regclass('supabase_migrations.schema_migrations') is not null then $history end if; end \$\$;"
} > "$sql"

psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -q -f - < "$sql"
echo "Updated"
