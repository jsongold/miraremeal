import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import type { Shop } from "./dishes";
import { notify } from "./inbox";
import type { RightStatus } from "./order-views";
import { gateway } from "./payments/gateway";
import { type Line, post } from "./payments/ledger";
import { changeRights } from "./rights";

type Refund = { key: string; reference: string; amount: number };

/**
 * Gives back in full what was paid for dishes: to who has them now, and from who got the money. Each dish only once.
 * The delivery fee goes back with the last dish of a delivery. Send what it returns with sendRefunds after the transaction.
 */
export async function refundRights(
  tx: TransactionSql, ids: string[], from: RightStatus[], reason: string, by: string,
): Promise<Refund[]> {
  const refunds: Refund[] = [];
  for (const id of await changeRights(tx, ids, from, "refunded", reason, by)) {
    const [right] = await tx<{ userId: string; orderId: string | null; originId: string; name: string; reference: string | null }[]>`
      select r.user_id, r.order_id, coalesce(r.origin_id, r.id) as origin_id, r.item ->> 'name' as name, p.reference
      from rights r left join payments p on p.order_id = r.order_id and p.status = 'succeeded' where r.id = ${id}`;
    const { userId, orderId, originId, name, reference } = right!;
    await tx`update listings set status = 'withdrawn' where right_id = ${id} and status = 'open'`;
    if (!orderId || !reference) continue;
    const paid = await tx<Line[]>`
      select account, amount, provider_id, right_id, note from ledger where kind = 'payment' and right_id = ${originId} and note is null
      union all
      select l.account, l.amount, l.provider_id, l.right_id, l.note from ledger l
      where l.kind = 'payment' and l.note = 'shipping' and l.right_id in (select g.id from ${delivery(tx, id)} g)
        and not exists (select from ${delivery(tx, id)} g where g.status <> 'refunded')`;
    const amount = -paid.reduce((sum, line) => sum + line.amount, 0);
    await post(tx, "refund", [
      { account: "service", amount: -amount, orderId, rightId: id, note: reason },
      ...paid.map((line): Line => ({
        account: line.account, amount: -line.amount, orderId, rightId: id, note: reason, ...(line.providerId && { providerId: line.providerId }),
      })),
    ]);
    await notify(tx, userId, "refunded", id, { name, amount: amount.toLocaleString("ja-JP") });
    refunds.push({ key: `refund_${id}`, reference, amount });
  }
  return refunds;
}

/** The dishes that came from the shop in the same delivery of the same order */
const delivery = (tx: TransactionSql, rightId: string) => tx`(
  select s.id, s.status from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
    join rights s on s.order_id = r.order_id join offers p on p.id = s.offer_id join menus n on n.id = p.menu_id
  where r.id = ${rightId} and o.method = 'delivery' and p.method = 'delivery' and n.provider_id = m.provider_id
    and (p.pickup_start at time zone 'Asia/Tokyo')::date = (o.pickup_start at time zone 'Asia/Tokyo')::date)`;

// ponytail: sent once. A real service needs a list of refunds to retry, because this can fail after the ledger says it is done
export async function sendRefunds(refunds: Refund[]): Promise<void> {
  for (const refund of refunds) await gateway().refund(refund);
}

/** What is ordered of a dish and not handed over yet, by time */
export type Affected = { offerId: string; method: "pickup" | "delivery"; start: Date; end: Date; count: number; numbers: string[] };
export async function listAffected(shop: Shop, menuId: string): Promise<Affected[]> {
  return db()<Affected[]>`
    select o.id as offer_id, o.method, o.pickup_start as start, max((r.item ->> 'pickupEnd')::timestamptz) as end, count(*)::integer as count,
      array_agg(distinct ord.number) filter (where ord.number is not null) as numbers
    from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id left join orders ord on ord.id = r.order_id
    where o.menu_id = ${menuId} and m.provider_id = ${shop.providerId} and r.status in ('valid', 'on_sale')
      and (r.item ->> 'consumeBy')::timestamptz > now()
    group by o.id order by o.pickup_start`;
}

/** The shop cannot make a dish for one time: stops selling it and refunds everyone. Returns how many, or null if it is not the shop's */
export async function cancelOffer(shop: Shop, offerId: string, reason: string): Promise<number | null> {
  const refunds = await db().begin(async (tx) => {
    // The same lock as for ordering, so that nobody buys it meanwhile
    const [menu] = await tx`select m.id from menus m where m.provider_id = ${shop.providerId}
      and m.id = (select menu_id from offers where id = ${offerId}) for update`;
    if (!menu) return null;
    await tx`update offers set status = 'stopped' where id = ${offerId}`;
    const rights = await tx<{ id: string }[]>`select id from rights where offer_id = ${offerId}`;
    return refundRights(tx, rights.map((r) => r.id), ["valid", "on_sale"], reason, shop.userId);
  });
  if (!refunds) return null;
  await sendRefunds(refunds);
  return refunds.length;
}
