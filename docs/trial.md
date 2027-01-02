# Trial with one shop

Purpose: what to do, in order, to take real orders with one real shop before real payments exist.

No money moves in the app. The buyer pays with cash at the shop or by bank transfer, and the operator records it per order number.

## Before the trial

1. Choose the shop. Finish its review and contract outside the app.
2. Take a backup of the production database. Check that it still has the first version, and that nobody needs what is in it:

   ```sh
   psql "$DATABASE_URL" -c "select to_regclass('efforts') is null as first_version" -c "select name from providers" -c "select user_id, count(*) from chat_messages group by 1" -c "select user_id, count(*) from proposals group by 1"
   ```

   Go on only if `first_version` is `t`, every shop is a sample, and the chats and meal plans of these members may be lost.
3. Update the tables and load the lists and settings. This deletes all shops, dishes, chats and meal plans for good, and keeps members and their preferences. It leaves out the first migration, which is already there. If anything fails, nothing changes:

   ```sh
   (echo 'truncate chat_messages, proposal_lines, proposals, offers, deadline_rules, menus, providers;'
    ls supabase/migrations/*.sql | tail -n +2 | xargs cat
    cat supabase/data.sql) | psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -f -
   ```

   Do not load `scripts/seed.sql`. Resale stays off without it.
4. Set `CRON_SECRET` in Vercel. Without it the daily job does not run: no new days go on sale, and dishes that nobody came for do not expire.
5. Leave `AUTH_MODE` at its production value. The dev login shows second-step codes on the screen.
6. Add the shop with `scripts/add-shop.sql` and two operators with `scripts/add-operator.sql`.
7. Each of them logs in with their email address and sets up an authenticator app. If one is lost, delete that person's row in `second_factors` and they can set it up again.

## The shop sets up

1. Shop details, with the place on the map.
2. Dishes, from the chat. Each needs its allergens confirmed, its nutrition, and how long it keeps.
3. Delivery areas and fees, then one plan for pickup and one for delivery.
4. On a real iPhone and a real Android phone, read a pickup code with the camera. Use the number if it fails.

## One pickup and one delivery

1. A buyer orders one of each. The shop sees them under Orders.
2. The operator finds the order number in `/operator` and records how it was paid.
3. After the order deadline, the shop sees the delivery address. It sends the delivery, marks it as delivered, and hands over the pickup by code or number.
4. Check that both dishes show as received.

## Practice a refund

1. One operator asks to refund a dish, with a reason. The other approves it.
2. Give the money back outside the app, because the app only records it.

## If something is wrong

- Food safety: stop the dish or the shop in `/operator`. New orders stop at once. Then the shop cancels the times that are affected, which records a full refund for everyone.
- The wrong dish was marked as handed over: this cannot be undone. The shop writes to the operator from its settings.
