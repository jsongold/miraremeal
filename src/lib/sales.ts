import "server-only";
import { db } from "./db";
import type { Month } from "./order-views";
import { gateway } from "./payments/gateway";
import { post } from "./payments/ledger";

// What a shop earned, from the ledger. What is owed to a shop is negative there, and positive here.

export type Sale = {
  id: string; at: Date; kind: "payment" | "refund" | "adjustment"; number: string | null; name: string | null; note: string | null;
  /** null for a delivery fee or an adjustment */
  price: number | null; amount: number;
};
export async function listSales(providerId: string, month: Month): Promise<Sale[]> {
  return db()<Sale[]>`
    select l.id::text as id, l.created_at as at, l.kind, o.number, r.item ->> 'name' as name, l.note,
      case when l.kind = 'payment' and l.note is null then (r.item ->> 'price')::integer end as price, -l.amount as amount
    from ledger l left join orders o on o.id = l.order_id left join rights r on r.id = l.right_id
    where l.account = 'shop' and l.provider_id = ${providerId} and l.kind <> 'payout'
      and to_char(l.created_at at time zone 'Asia/Tokyo', 'YYYY-MM') = ${month}
    order by l.id desc`;
}

export type Payout = { id: string; at: Date; amount: number };
export async function listPayouts(providerId: string): Promise<Payout[]> {
  return db()<Payout[]>`
    select id::text as id, created_at as at, amount from ledger
    where account = 'shop' and kind = 'payout' and provider_id = ${providerId} order by id desc limit 24`;
}

/** What can be sent to each shop: everything for dishes whose day is over, without what was sent already */
export type Due = { providerId: string; name: string; amount: number };
export async function listDue(providerId: string | null = null): Promise<Due[]> {
  return db()<Due[]>`
    select p.id as provider_id, p.name, coalesce(-sum(l.amount), 0)::integer as amount
    from providers p left join (ledger l left join rights r on r.id = l.right_id left join offers o on o.id = r.offer_id)
      on l.provider_id = p.id and l.account = 'shop'
        and (o.id is null or o.pickup_start < (now() at time zone 'Asia/Tokyo')::date::timestamp at time zone 'Asia/Tokyo')
    where ${providerId}::uuid is null or p.id = ${providerId} group by p.id order by p.name`;
}

/** Records what is sent to a shop now. Returns the amount, which is 0 if nothing is due */
export async function payOut(providerId: string): Promise<number> {
  const payout = await db().begin(async (tx) => {
    await tx`select from providers where id = ${providerId} for update`;
    const [due] = await listDue(providerId);
    if (!due || due.amount <= 0) return null;
    await post(tx, "payout", [{ account: "shop", amount: due.amount, providerId }, { account: "service", amount: -due.amount }]);
    return due.amount;
  });
  if (payout === null) return 0;
  await gateway().payOut({ key: `payout_${crypto.randomUUID()}`, providerId, amount: payout });
  return payout;
}

/** Dishes of the shop that were offered for resale, newest first. Without who sold or bought them */
export type ShopListing = { id: string; name: string; start: Date; status: "open" | "sold" | "withdrawn" | "unsold"; number: string | null };
export async function listShopListings(providerId: string): Promise<ShopListing[]> {
  return db()<ShopListing[]>`
    select l.id, r.item ->> 'name' as name, o.pickup_start as start, l.status, ord.number
    from listings l join rights r on r.id = l.right_id join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
      left join orders ord on ord.id = r.order_id
    where m.provider_id = ${providerId} order by l.created_at desc limit 30`;
}

export type ResaleTerms = { resaleAllowed: boolean; resaleCloseHours: number };
export async function getResaleTerms(providerId: string): Promise<ResaleTerms> {
  const [row] = await db()<ResaleTerms[]>`select resale_allowed, resale_close_hours from providers where id = ${providerId}`;
  return row!;
}
/** Applies to dishes offered from now on */
export async function saveResaleTerms(providerId: string, terms: ResaleTerms): Promise<void> {
  await db()`update providers set ${db()(terms)} where id = ${providerId}`;
}
