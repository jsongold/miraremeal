# MiraReMeal

Reserve a week of meals from nearby shops at once, in Japanese or English. Payments are a mock: everything is recorded, but no money moves. All shops, dishes, prices, nutrition values and pictures in this repository are samples.

| Who | Where | What they do |
|---|---|---|
| Buyers | `/` | Search, plan a week, order, pick up with a code, pass a dish on. They sign up at their first order |
| Shops | `/admin` | Register dishes by chat, choose the days, hand over, refund, see sales |
| Operators | `/operator` | Stop sales in an emergency, approve refunds, answer shops |

## Run

Requires Node.js 22+, pnpm, and Docker.

```sh
make setup           # install, create .env.local, start PostgreSQL, load sample data (safe to re-run)
make dev             # http://localhost:3000
pnpm samples load    # optional, with the app running: more sample dishes and plans
```

Log in with any email address. `shop@example.com` runs a sample shop, and `operator1@example.com` and `operator2@example.com` are operators. Their second login step shows its code on the screen.

To add your own shop, or an operator with `scripts/add-operator.sql` and `-v email=...`:

```sh
docker compose exec -T db psql -U postgres -d miraremeal -1 -v ON_ERROR_STOP=1 -v area=sample -v area_name=Sample \
  -v shop="My shop" -v address="1-1 Sample" -v contact="03-0000-0000" -v member=me@example.com -f - < scripts/add-shop.sql
```

Run `make db-reset` after pulling new migrations, or when the sample meals run out after 5 weeks. It deletes your local data.

## Check

```sh
make check   # lint, types and tests. Wipes the database in TEST_DATABASE_URL
```

## How it fits together

Screens (`src/app`) → API at `/api/v1` (`src/api`) → rules (`src/lib`) → PostgreSQL

- Screens only use the API: pages call `read()`, and buttons call `send()` or `useAsk()`. Lint stops them from going past it. `src/api/routes` lists everything the API answers.
- `supabase/migrations/` only changes tables. `supabase/data.sql` has the lists and settings every database needs, and `scripts/` has the samples.
- `src/lib/payments/gateway.ts` is what a real payment service has to fill.
- To add a language, copy the shape of `src/lib/i18n/ja.ts` and add it to `locales.ts` and `messages.ts`. The screens for shops and operators are in Japanese only.

Programs can add shops, dishes and plans in batches of up to 50 (`src/api/routes/batch.ts`). Dishes of a real shop arrive as drafts. On a server this needs `BATCH_SECRET`. `pnpm samples remove` deletes the sample shops and the orders made there.

To try the app with a real shop, or to update production, follow [docs/trial.md](docs/trial.md).
