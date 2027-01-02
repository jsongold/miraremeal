import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import { issueCodes } from "./handover";
import type { Locale } from "./i18n/locales";
import { notify } from "./inbox";
import type { RightStatus } from "./order-views";
import { creditOf } from "./payments/fee";
import { post } from "./payments/ledger";
import { changeRights } from "./rights";
import { getCheckoutSettings, isResaleOn } from "./settings";
import type { DateString, Preferences } from "./types";

// Offering a dish to others, and what happens when someone has paid for it. Sold at the price it was bought for.

export type ResaleFailure = "off" | "closed" | "gone" | "busy";

/** Offers the user's own dish to others. It stays theirs until someone has paid */
export async function offerRight(userId: string, rightId: string, now = new Date()): Promise<ResaleFailure | null> {
  if (!(await isResaleOn())) return "off";
  return db().begin(async (tx) => {
    const [right] = await tx<{ price: number; closesAt: Date; allowed: boolean }[]>`
      select (r.item ->> 'price')::integer as price, o.pickup_start - make_interval(hours => p.resale_close_hours) as closes_at, p.resale_allowed as allowed
      from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id join providers p on p.id = m.provider_id
      where r.id = ${rightId} and r.user_id = ${userId} and r.status = 'valid' for update of r`;
    if (!right) return "gone";
    if (!right.allowed) return "off";
    if (right.closesAt <= now) return "closed";
    await changeRights(tx, [rightId], ["valid"], "on_sale", "offered for resale", userId);
    await tx`insert into listings (right_id, price, closes_at) values (${rightId}, ${right.price}, ${right.closesAt})`;
    return null;
  });
}

/** Takes a dish back, unless someone is paying for it now */
export async function withdraw(userId: string, rightId: string): Promise<ResaleFailure | null> {
  return db().begin(async (tx) => {
    const [listing] = await tx<{ id: string; busy: boolean }[]>`
      select l.id, coalesce(l.held_until > now(), false) as busy from listings l join rights r on r.id = l.right_id
      where l.right_id = ${rightId} and r.user_id = ${userId} and l.status = 'open' for update of l`;
    if (!listing) return "gone";
    if (listing.busy) return "busy";
    await tx`update listings set status = 'withdrawn', settled_at = now() where id = ${listing.id}`;
    await changeRights(tx, [rightId], ["on_sale"], "valid", "withdrawn", userId);
    return null;
  });
}

/** Ends the offers that nobody bought in time. Their holders can still receive the dish */
export async function closeListings(now = new Date()): Promise<void> {
  await db().begin(async (tx) => {
    const ended = await tx<{ rightId: string; userId: string; name: string }[]>`
      update listings l set status = 'unsold', settled_at = now() from rights r
      where r.id = l.right_id and l.status = 'open' and l.closes_at <= ${now} and (l.held_until is null or l.held_until <= ${now})
      returning l.right_id, r.user_id, r.item ->> 'name' as name`;
    for (const { rightId, userId, name } of ended) {
      await changeRights(tx, [rightId], ["on_sale"], "valid", "not resold", null);
      await notify(tx, userId, "unsold", rightId, { name });
    }
  });
}

export type Listing = {
  id: string; price: number; closesAt: Date; date: DateString; name: string; image: string | null; method: "pickup" | "delivery"; allergens: string[];
  providerName: string; start: Date; end: Date; consumeBy: Date; isOwn: boolean; needsCooking: boolean;
};
/** What others offer now in an area. Dishes with an excluded allergen are left out, and so are those without allergen information */
export async function listListings(userId: string, { excludedAllergens: excluded, areaId }: Pick<Preferences, "excludedAllergens" | "areaId">, locale: Locale, id: string | null = null): Promise<Listing[]> {
  return db()<Listing[]>`
    select l.id, l.price, l.closes_at, r.eat_date::text as date, coalesce(r.item -> 'nameTranslations' ->> ${locale}::text, r.item ->> 'name') as name,
      r.item ->> 'image' as image, r.item ->> 'method' as method, r.item -> 'allergens' as allergens, r.item ->> 'providerName' as provider_name,
      (r.item ->> 'pickupStart')::timestamptz as start, (r.item ->> 'pickupEnd')::timestamptz as end, (r.item ->> 'consumeBy')::timestamptz as consume_by,
      r.user_id = ${userId} as is_own, (r.item ->> 'needsCooking')::boolean as needs_cooking
    from listings l join rights r on r.id = l.right_id
      join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id join providers p on p.id = m.provider_id
    where l.status = 'open' and l.closes_at > now() and (l.held_until is null or l.held_until <= now())
      and (${id}::uuid is null or l.id = ${id}) and r.user_id <> ${userId}
      and p.area_id = ${areaId}
      and (o.method = 'pickup' or exists (select from shipping_fees f where f.provider_id = p.id and f.area_id = ${areaId}))
      and not exists (select from stops s where s.lifted_at is null and (s.scope, s.target) in (('area', p.area_id), ('provider', p.id::text), ('menu', m.id::text)))
      and (${excluded.length === 0} or (jsonb_array_length(r.item -> 'allergens') > 0 and not (r.item -> 'allergens') ?| ${excluded}::text[]))
    order by r.eat_date, l.created_at`;
}

/** Keeps a listing for an order while it is paid, and makes the next person's right. Returns false if someone else was first */
export async function holdListing(tx: TransactionSql, listingId: string, orderId: string, userId: string, hold: string): Promise<boolean> {
  const [held] = await tx<{ rightId: string }[]>`
    update listings set held_by = ${orderId}, held_until = least(now() + ${hold}::interval, closes_at)
    where id = ${listingId} and status = 'open' and closes_at > now() and (held_until is null or held_until <= now()) returning right_id`;
  if (!held) return false;
  await tx`
    insert into rights (user_id, offer_id, order_id, eat_date, meal_time, status, held_until, item, origin_id)
    select ${userId}, offer_id, ${orderId}, eat_date, meal_time, 'pending', now() + ${hold}::interval, item, coalesce(origin_id, id)
    from rights where id = ${held.rightId}`;
  return true;
}

export const releaseListing = (tx: TransactionSql, orderId: string) =>
  tx`update listings set held_by = null, held_until = null where held_by = ${orderId} and status = 'open'`;

/** Hands the dish over to the person who paid. Returns false if it was taken back or its time is over */
export async function completeResale(tx: TransactionSql, listingId: string, orderId: string, amount: number): Promise<boolean> {
  const [listing] = await tx<{ rightId: string }[]>`
    update listings set status = 'sold', settled_at = now()
    where id = ${listingId} and status = 'open' and held_by = ${orderId} and closes_at > now() returning right_id`;
  if (!listing) return false;
  const [old] = await tx<{ userId: string; name: string; status: RightStatus }[]>`select user_id, item ->> 'name' as name, status from rights where id = ${listing.rightId}`;
  const changed = await changeRights(tx, [listing.rightId], ["on_sale"], "sold", "resold", null);
  if (changed.length === 0) throw new Error(`Listing ${listingId} was open for a right that is ${old?.status}`);
  const [next] = await tx<{ id: string }[]>`update rights set status = 'valid', held_until = null where order_id = ${orderId} returning id`;
  await tx`insert into right_events ${tx({ rightId: next!.id, fromStatus: "pending", toStatus: "valid", reason: "bought in resale", changedBy: null })}`;
  await issueCodes(tx, [next!.id]);
  const credit = creditOf(amount);
  await post(tx, "resale", [
    { account: "service", amount, orderId, rightId: next!.id },
    { account: "credit", amount: -credit, userId: old!.userId, orderId, rightId: listing.rightId },
    { account: "platform", amount: credit - amount, orderId, rightId: next!.id },
  ]);
  await notify(tx, old!.userId, "sold", listing.rightId, { name: old!.name, amount: credit.toLocaleString("ja-JP") });
  return true;
}

/** What is left from dishes that were resold, without what is too old. It cannot be spent before real payments exist */
export async function getCredit(userId: string): Promise<number> {
  const { creditDays } = await getCheckoutSettings();
  const [row] = await db()<{ credit: number }[]>`
    select coalesce(-sum(amount), 0)::integer as credit from ledger
    where account = 'credit' and user_id = ${userId} and created_at > now() - make_interval(days => ${creditDays})`;
  return row!.credit;
}
