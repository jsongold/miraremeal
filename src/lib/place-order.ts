import "server-only";
import { randomInt } from "node:crypto";
import type { TransactionSql } from "postgres";
import { getAddress } from "./addresses";
import { type Review, reviewPlan } from "./checkout";
import { jstDate } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { issueCodes } from "./handover";
import { findOutOfArea } from "./offers";
import { getRights } from "./orders";
import { gateway, type Outcome, type PaymentNotice } from "./payments/gateway";
import { feeOf } from "./payments/fee";
import { type Line, post } from "./payments/ledger";
import { getPreferences, getTaps } from "./preferences";
import { getCurrentPlan } from "./proposals";
import { completeResale, holdListing, listListings, releaseListing } from "./resale";
import { isResaleOn } from "./settings";

// From the order review to a paid order. Stock is held first, then paid, then confirmed once.

const HOLD = "10 minutes";
/** A payment that is being checked keeps its stock longer */
const PENDING_HOLD = "1 day";
// Without letters and digits that look alike
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newNumber = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

export type PlaceFailure = "changed" | "soldOut";
export type OrderStatus = "pending" | "paid" | "failed";

/** Places the order of a plan. total is what the person saw and agreed to. Repeating it returns the same order */
export async function placeOrder(
  userId: string, proposalId: string, total: number, outcome?: Outcome, now = new Date(),
): Promise<{ orderId: string } | { error: PlaceFailure }> {
  await dropAbandoned(userId);
  const existing = async () => {
    const [order] = await db()<{ id: string }[]>`
      select id from orders where proposal_id = ${proposalId} and user_id = ${userId} and status <> 'failed'`;
    return order ? { orderId: order.id } : { error: "changed" as const };
  };
  const [plan, prefs, taps, address] = await Promise.all([
    getCurrentPlan(userId, proposalId, DEFAULT_LOCALE), getPreferences(userId), getTaps(userId), getAddress(userId),
  ]);
  if (!plan) return existing();
  if (!prefs || !taps.allergensAnswered || plan.meals.length === 0) return { error: "changed" };
  const [outOfArea, rights] = await Promise.all([
    findOutOfArea(plan.meals.flatMap((meal) => meal.dishes.map((d) => d.id)), prefs.areaId),
    getRights(userId, jstDate(now), null, DEFAULT_LOCALE),
  ]);
  const review = reviewPlan(plan, { ...prefs, outOfArea, rights, now });
  if (review.groups.some((g) => g.lines.some((l) => l.problem === "soldOut"))) return { error: "soldOut" };
  if (review.blocked || review.changed || review.total !== total || (review.needsAddress && !address)) return { error: "changed" };

  const held = await db().begin(async (tx) => {
    const [locked] = await tx`select id from proposals where id = ${proposalId} and status = 'proposed' for update`;
    if (!locked) return null;
    const [order] = await tx<{ id: string }[]>`
      insert into orders (number, user_id, proposal_id, address, subtotal, shipping)
      values (${newNumber()}, ${userId}, ${proposalId}, ${review.needsAddress ? tx.json({ ...address! }) : null}, ${review.subtotal}, ${review.shipping})
      returning id`;
    if (!(await holdStock(tx, userId, order!.id, review))) throw new SoldOut();
    await tx`update proposals set status = 'ordered' where id = ${proposalId}`;
    const reference = `order_${order!.id}`;
    await tx`insert into payments (order_id, reference, amount, status) values (${order!.id}, ${reference}, ${total}, 'pending')`;
    return { orderId: order!.id, reference };
  }).catch((error) => { if (error instanceof SoldOut) return "soldOut" as const; throw error; });
  if (held === "soldOut") return { error: "soldOut" };
  if (!held) return existing();
  await settle(await gateway().pay({ reference: held.reference, amount: total, ...(outcome && { outcome }) }));
  return { orderId: held.orderId };
}

/** Buys a dish that someone else offers. Its holder changes only when the payment succeeds. Repeating it returns the same order */
export async function buyListing(
  userId: string, listingId: string, total: number, outcome?: Outcome,
): Promise<{ orderId: string } | { error: PlaceFailure }> {
  await dropAbandoned(userId);
  const [own] = await db()<{ id: string }[]>`select id from orders where listing_id = ${listingId} and user_id = ${userId} and status <> 'failed'`;
  if (own) return { orderId: own.id };
  const [prefs, taps, address] = await Promise.all([getPreferences(userId), getTaps(userId), getAddress(userId)]);
  if (!prefs || !taps.allergensAnswered || !(await isResaleOn())) return { error: "changed" };
  const [listing] = await listListings(userId, prefs, DEFAULT_LOCALE, listingId);
  if (!listing) return { error: "soldOut" };
  const delivery = listing.method === "delivery";
  if (listing.price !== total || (delivery && !address)) return { error: "changed" };
  const reference = await db().begin(async (tx) => {
    const [order] = await tx<{ id: string }[]>`
      insert into orders (number, user_id, listing_id, address, subtotal, shipping)
      values (${newNumber()}, ${userId}, ${listingId}, ${delivery ? tx.json({ ...address! }) : null}, ${total}, 0) returning id`;
    if (!(await holdListing(tx, listingId, order!.id, userId, HOLD))) throw new SoldOut();
    await tx`insert into payments (order_id, reference, amount, status) values (${order!.id}, ${`order_${order!.id}`}, ${total}, 'pending')`;
    return order!.id;
  }).catch((error) => { if (error instanceof SoldOut) return null; throw error; });
  if (!reference) return { error: "soldOut" };
  await settle(await gateway().pay({ reference: `order_${reference}`, amount: total, ...(outcome && { outcome }) }));
  return { orderId: reference };
}

class SoldOut extends Error {}

/** Adds the rights of an order, and returns false if that is more than there is */
async function holdStock(tx: TransactionSql, userId: string, orderId: string, review: Review): Promise<boolean> {
  const lines = review.groups.flatMap((g) => g.lines);
  const offerIds = [...new Set(lines.map((l) => l.dish.id))];
  // One order at a time per dish, always locked in the same order
  await tx`select from menus where id in (select menu_id from offers where id = any(${offerIds}::uuid[])) order by id for update`;
  // The item is copied here, so that later changes of the shop do not reach what is ordered (CG-04)
  for (const { date, dish } of lines) {
    await tx`
      insert into rights (user_id, offer_id, order_id, eat_date, meal_time, status, held_until, item)
      select ${userId}, d.id, ${orderId}, ${date}, d.meal_time, 'pending', now() + ${HOLD}::interval, ${tx.json({
        name: dish.name, price: dish.price, image: dish.image, level: dish.level, method: dish.method, homeMinutes: dish.homeMinutes,
        needsCooking: dish.needsCooking, cookingSteps: dish.cookingSteps, storageId: dish.storageId, kcal: dish.kcal, protein: dish.protein,
        salt: dish.salt, allergens: dish.allergens, providerId: dish.providerId, providerName: dish.providerName,
        pickupStart: dish.pickupStart.toISOString(), pickupEnd: dish.pickupEnd.toISOString(), consumeBy: dish.consumeBy.toISOString(),
        orderDeadline: dish.orderDeadline.toISOString(),
      })} || jsonb_build_object('nameTranslations', d.name_translations, 'ingredients', d.ingredients, 'dateType', d.date_type,
        'providerAddress', d.provider_address)
      from offer_details d where d.id = ${dish.id}`;
  }
  const [count] = await tx<{ held: number }[]>`select count(*)::integer as held from rights where order_id = ${orderId}`;
  return count!.held === lines.length && !(await isOverSold(tx, orderId));
}

/** Whether the dishes of an order are sold more often than their offers and days allow, or the shop can no longer make them */
async function isOverSold(tx: TransactionSql, orderId: string): Promise<boolean> {
  const [row] = await tx<{ over: boolean }[]>`
    with own as (
      select distinct o.id, o.status, o.capacity, o.menu_id, m.daily_count, (o.pickup_start at time zone 'Asia/Tokyo')::date as day
      from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id where r.order_id = ${orderId})
    select exists (select from own where own.status = 'stopped' or
      (select count(*) from taken_rights t where t.offer_id = own.id) > capacity
      or (select count(*) from offers s join taken_rights t on t.offer_id = s.id
        where s.menu_id = own.menu_id and (s.pickup_start at time zone 'Asia/Tokyo')::date = own.day) > daily_count) as over`;
  return row!.over;
}

/** Applies what the payment service says. The same notice twice changes nothing (one order is confirmed once) */
export async function settle({ reference, status }: PaymentNotice): Promise<void> {
  const refund = await db().begin(async (tx) => {
    const [payment] = await tx<{ id: string; orderId: string; amount: number; listingId: string | null }[]>`
      select p.id, p.order_id, p.amount, o.listing_id from payments p join orders o on o.id = p.order_id
      where p.reference = ${reference} and p.status = 'pending' and o.status = 'pending' for update`;
    if (!payment) return null;
    const { orderId, amount, listingId } = payment;
    if (status === "pending") {
      await tx`update rights set held_until = now() + ${PENDING_HOLD}::interval where order_id = ${orderId}`;
      await tx`update listings set held_until = closes_at where held_by = ${orderId} and status = 'open'`;
      return null;
    }
    await tx`update payments set status = ${status} where id = ${payment.id}`;
    if (status === "failed") { await fail(tx, orderId); return null; }
    if (listingId) {
      if (!(await completeResale(tx, listingId, orderId, amount))) return giveBack(tx, orderId, reference, amount);
      await tx`update orders set status = 'paid', settled_at = now() where id = ${orderId}`;
      return null;
    }
    // The hold may have ended before the answer came, and someone else may have bought it
    await tx`select from menus where id in (
      select o.menu_id from rights r join offers o on o.id = r.offer_id where r.order_id = ${orderId}) order by id for update`;
    await tx`update rights set status = 'valid', held_until = null where order_id = ${orderId}`;
    if (await isOverSold(tx, orderId)) return giveBack(tx, orderId, reference, amount);
    await tx`update orders set status = 'paid', settled_at = now() where id = ${orderId}`;
    await postPayment(tx, orderId, amount);
    await issueCodes(tx, (await tx<{ id: string }[]>`select id from rights where order_id = ${orderId}`).map((r) => r.id));
    return null;
  });
  if (refund) await gateway().refund(refund);
}

/** Paid too late to get it. The money came in and goes back at once */
async function giveBack(tx: TransactionSql, orderId: string, reference: string, amount: number) {
  await fail(tx, orderId);
  for (const [kind, sum] of [["payment", amount], ["refund", -amount]] as const) {
    await post(tx, kind, [{ account: "service", amount: sum, orderId }, { account: "platform", amount: -sum, orderId, note: "late" }]);
  }
  return { key: `late_${orderId}`, reference, amount };
}

async function postPayment(tx: TransactionSql, orderId: string, amount: number): Promise<void> {
  const dishes = await tx<{ id: string; price: number; providerId: string }[]>`
    select id, (item ->> 'price')::integer as price, item ->> 'providerId' as provider_id from rights where order_id = ${orderId}`;
  // One fee per shop and day, the same as in the review
  const fees = await tx<{ providerId: string; fee: number; rightId: string }[]>`
    select m.provider_id, f.fee, min(r.id::text) as right_id from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
      join providers p on p.id = m.provider_id join shipping_fees f on f.provider_id = p.id and f.area_id = p.area_id
    where r.order_id = ${orderId} and o.method = 'delivery'
    group by m.provider_id, f.fee, (o.pickup_start at time zone 'Asia/Tokyo')::date`;
  const lines: Line[] = dishes.flatMap(({ id, price, providerId }): Line[] => [
    { account: "shop", amount: feeOf(price) - price, providerId, orderId, rightId: id },
    { account: "platform", amount: -feeOf(price), orderId, rightId: id },
  ]);
  const shipping = amount - dishes.reduce((sum, d) => sum + d.price, 0);
  // A fee that changed while paying is shared out from what was really paid
  const listed = fees.reduce((sum, f) => sum + f.fee, 0);
  let left = shipping;
  fees.forEach(({ providerId, fee, rightId }, i) => {
    const part = i === fees.length - 1 ? left : listed === 0 ? 0 : Math.floor((shipping * fee) / listed);
    left -= part;
    lines.push({ account: "shop", amount: -part, providerId, orderId, rightId, note: "shipping" });
  });
  // No fee is listed any more, so the operator sorts it out
  if (fees.length === 0) lines.push({ account: "platform", amount: -shipping, orderId, note: "shipping" });
  await post(tx, "payment", [{ account: "service", amount, orderId }, ...lines]);
}

/** Gives back the stock, and the plan so that it can be paid again */
async function fail(tx: TransactionSql, orderId: string): Promise<void> {
  await releaseListing(tx, orderId);
  await tx`delete from rights where order_id = ${orderId}`;
  const [order] = await tx<{ proposalId: string; userId: string }[]>`
    update orders set status = 'failed', settled_at = now() where id = ${orderId} returning proposal_id, user_id`;
  // Not if the person started another order meanwhile, because there is one at a time
  await tx`update proposals p set status = 'proposed' where id = ${order!.proposalId} and status = 'ordered'
    and (conditions -> 'draft' is null or not exists (select from proposals q
      where q.user_id = ${order!.userId} and q.status = 'proposed' and q.conditions -> 'draft' is not null))`;
}

/** Orders that stopped before the payment was even started */
async function dropAbandoned(userId: string): Promise<void> {
  const stuck = await db()<{ reference: string }[]>`
    select p.reference from payments p join orders o on o.id = p.order_id
    where o.user_id = ${userId} and o.status = 'pending' and not exists (
      select from rights r where r.order_id = o.id and r.held_until > now())`;
  for (const { reference } of stuck) await settle({ reference, status: "failed" });
}

export type PlacedOrder = {
  id: string; number: string; status: OrderStatus; total: number; proposalId: string | null; reference: string;
  /** false if another order took the place of the plan */
  canRetry: boolean;
};
export async function getOrder(userId: string, id: string): Promise<PlacedOrder | null> {
  const [order] = await db()<PlacedOrder[]>`
    select o.id, o.number, o.status, o.subtotal + o.shipping as total, o.proposal_id, p.reference,
      exists (select from proposals q where q.id = o.proposal_id and q.status = 'proposed') as can_retry
    from orders o join payments p on p.order_id = o.id where o.id = ${id} and o.user_id = ${userId}`;
  return order ?? null;
}
