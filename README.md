# MiraReMeal

Reserve a week of meals from nearby shops at once. So far there is Search (the top screen), an inbox (suggestions and deadlines from the app), Orders (choose the days, ordered, calendar), My page (preferences), signup, ordering, pickup codes and resale. Shops run their side at `/shop` and the operator at `/operator`. Payments are a mock: everything is recorded, but no money moves. People can start without signing up and are asked to sign up at their first order. Available in Japanese and English.

## Run

Requires Node.js 22+, pnpm, and Docker.

```sh
make setup   # install, create .env.local, start PostgreSQL, load sample data (safe to re-run)
make dev     # http://localhost:3000
```

Local development uses a temporary login that only asks for an email address. `shop@example.com` runs a sample shop, and `operator1@example.com` and `operator2@example.com` are operators. Their second login step shows its code on the screen. The sample meals cover 5 weeks from today, so run `pnpm db:reset` again after a while.

`make setup` does not update a database that already has tables. After pulling new migrations, run `make db-reset` (this deletes your local data).

With the app running, `pnpm samples load` adds the full set of sample dishes and plans, and `pnpm samples remove` takes the sample shops away again, with the orders made there. Both send small batches to the API and leave real shops alone. For another server, add its address and set `BATCH_SECRET` to the same value on both sides.

## Check

```sh
pnpm lint
pnpm typecheck
pnpm test                    # wipes and uses the database in TEST_DATABASE_URL
```

## Contents

- `supabase/migrations/` table definitions, using only standard PostgreSQL features. They never add or change data
- `supabase/data.sql` the lists and settings every database needs, such as allergens. Load it after the migrations. It is safe to run again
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
- `src/api` the backend API at `/api/v1`. `routes` lists everything it answers. Pages use `read()`, and buttons use `useAsk()` or `send()`, and screens do not reach past it
- `src/api/routes/batch.ts` adds shops, dishes and plans in batches of up to 50, for programs that make catalog data. Dishes of a real shop arrive as drafts
- `src/lib/place-order.ts` placing orders and what happens when a payment succeeds or fails. `src/lib/payments/gateway.ts` is the interface that a real payment service has to fill, and `ledger.ts` records every movement of money
- `src/lib/handover.ts` pickup codes, and the only place that decides if a dish can be handed over
- `src/lib/refunds.ts`, `src/lib/resale.ts`, `src/lib/sales.ts` cancelling, reselling, and what a shop earns
- `src/lib/dishes.ts`, `src/lib/dish-chat.ts`, `src/lib/plans.ts` what a shop sells, and when
- `src/lib/operator.ts` emergency stops, and money moved by hand with a second person
- `src/lib/daily.ts` the daily job, called at `/api/cron`
- `docs/trial.md` how to run the first trial with a real shop
- `src/lib/auth.ts` login. `supabase-login.ts` verifies the email address, and our own cookie keeps the session
- `src/lib/i18n/` text for each language. `ja.ts` defines the shape. To add a language, write a file with the same shape and add it to `locales.ts` and `messages.ts`. Translated names of dishes, allergens and areas go in `name_translations` in the tables
- `src/app/` screens

All shops, dishes, prices, nutrition values and dish pictures are samples.
