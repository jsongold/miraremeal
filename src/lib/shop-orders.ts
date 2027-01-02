import "server-only";
import { db } from "./db";
import type { RightStatus } from "./order-views";
import type { DateString } from "./types";

/** One ordered dish as the shop sees it. Who bought it is left out on purpose */
export type ShopOrder = {
  rightId: string; number: string | null; status: RightStatus; date: DateString; name: string; method: "pickup" | "delivery";
  start: Date; end: Date; deadline: Date | null; allergens: string[]; createdAt: Date;
  /** Only for deliveries whose order deadline has passed, and without a name or phone number */
  address: { postalCode: string; address: string; building: string } | null;
};

/** Orders to make and hand over from the day on, by time */
export async function listShopOrders(providerId: string, from: DateString, now = new Date()): Promise<ShopOrder[]> {
  return db()<ShopOrder[]>`
    select r.id as right_id, ord.number, r.status, (o.pickup_start at time zone 'Asia/Tokyo')::date::text as date,
      r.item ->> 'name' as name, o.method, o.pickup_start as start, (r.item ->> 'pickupEnd')::timestamptz as end,
      (r.item ->> 'orderDeadline')::timestamptz as deadline, coalesce(r.item -> 'allergens', '[]') as allergens, r.created_at,
      case when o.method = 'delivery' and ord.address is not null and coalesce((r.item ->> 'orderDeadline')::timestamptz, r.created_at) <= ${now} then jsonb_build_object(
        'postalCode', ord.address ->> 'postalCode', 'address', ord.address ->> 'address', 'building', ord.address ->> 'building') end as address
    from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id left join orders ord on ord.id = r.order_id
    where m.provider_id = ${providerId} and r.status not in ('pending', 'sold', 'refunded')
      and o.pickup_start >= ${from}::date::timestamp at time zone 'Asia/Tokyo'
    order by o.pickup_start, o.method desc, ord.number, r.id`;
}

/** Orders that came in since the member last looked */
export async function countNewOrders(userId: string): Promise<number> {
  const [row] = await db()<{ count: number }[]>`
    select count(distinct ord.id)::integer as count from provider_members pm join menus m on m.provider_id = pm.provider_id
      join offers o on o.menu_id = m.id join rights r on r.offer_id = o.id join orders ord on ord.id = r.order_id
    where pm.user_id = ${userId} and ord.status = 'paid' and ord.settled_at > pm.orders_seen_at`;
  return row!.count;
}
export async function seeOrders(userId: string): Promise<void> {
  await db()`update provider_members set orders_seen_at = now() where user_id = ${userId}`;
}
