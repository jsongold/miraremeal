# MiraReMeal

Reserve a week of meals from nearby shops at once. So far there is Search (the top screen), an inbox (suggestions and deadlines from the app), Orders (choose the days, ordered, calendar), My page (preferences), signup and the order review. Payments and placing orders do not exist yet. People can start without signing up and are asked to sign up at their first order. Available in Japanese and English.

## Run

Requires Node.js 22+, pnpm, and Docker.

```sh
make setup   # install, create .env.local, start PostgreSQL, load sample data (safe to re-run)
make dev     # http://localhost:3000
```

Local development uses a temporary login that only asks for an email address. The sample meals cover 5 weeks from today, so run `pnpm db:reset` again after a while.

`make setup` does not update a database that already has tables. After pulling new migrations, run `make db-reset` (this deletes your local data).

To add the test products, or extend their offers to 5 weeks from today, without deleting anything: `docker compose exec -T db psql -U postgres -d miraremeal -1 -v ON_ERROR_STOP=1 < scripts/test-products.sql`

## Check

```sh
pnpm lint
pnpm typecheck
pnpm test                    # wipes and uses the database in TEST_DATABASE_URL
```

## Contents

- `supabase/migrations/` table definitions, using only standard PostgreSQL features
- `src/lib/planner.ts` rules for building a meal plan. Depends on neither the database nor the UI
- `src/lib/offers.ts` finds what can be ordered. Allergens, effort limit, deadlines, stock and delivery areas are always enforced here
- `src/lib/proposals.ts` reads and writes meal plan proposals. Every change makes a new version and is recorded
- `src/lib/chat.ts` picks the set of dishes shown in the inbox, from the preferences and what Orders already has
- `src/lib/inbox.ts` which messages are new, the reactions to them and the earlier sets
- `src/lib/settings.ts` which rules to use (Mode) and the available choices. Stored in the `settings` table, where changes add a row
- `src/lib/registration.ts` when to ask for signup
- `src/lib/order-draft.ts` the week being put together in Orders
- `src/lib/saved.ts` liked dishes. `src/lib/order-views.ts` is how Orders is shown, and `src/lib/orders.ts` reads the rights to receive dishes
- `src/lib/checkout.ts` the order review. Checks stock, prices, deadlines and allergens again right before ordering
- `src/lib/auth.ts` login. `supabase-login.ts` verifies the email address, and our own cookie keeps the session
- `src/lib/i18n/` text for each language. `ja.ts` defines the shape. To add a language, write a file with the same shape and add it to `locales.ts` and `messages.ts`. Translated names of dishes, allergens and areas go in `name_translations` in the tables
- `src/app/` screens

All shops, dishes, prices, nutrition values and dish pictures are samples.
