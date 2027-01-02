import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import type { Shop } from "./dishes";
import type { Plan, PlanFields } from "./plan-fields";
import type { DateString } from "./types";

// Plans, delivery fees and closed days of a shop. offer_details reads them, so a change applies at once.

const DAYS_AHEAD = 35;

export async function listPlans(providerId: string): Promise<Plan[]> {
  return db()<Plan[]>`
    select id, name, method, weekdays, to_char(start_time, 'HH24:MI') as start_time, window_minutes, cutoff_days,
      to_char(cutoff_time, 'HH24:MI') as cutoff_time, place, temperature, status,
      array(select menu_id from plan_menus where plan_id = plans.id) as menu_ids
    from plans where provider_id = ${providerId} and status <> 'deleted' order by created_at, id`;
}

/**
 * Makes the offers of active plans for the next 5 weeks. Safe to run at any time and as often as needed.
 * If two plans sell a dish at the same time in the same way, the older one counts.
 */
export async function makeOffers(providerId: string | null = null): Promise<void> {
  await db()`
    insert into offers (menu_id, method, pickup_start, capacity, plan_id)
    select distinct on (x.menu_id, p.method, s.start) x.menu_id, p.method, s.start, 1000, p.id
    from plans p join plan_menus x on x.plan_id = p.id,
      generate_series(0, ${DAYS_AHEAD}) as n (day),
      lateral (select (now() at time zone 'Asia/Tokyo')::date + n.day as date) d,
      lateral (select (d.date + p.start_time) at time zone 'Asia/Tokyo' as start) s
    where p.status = 'active' and (${providerId}::uuid is null or p.provider_id = ${providerId})
      and extract(isodow from d.date) - 1 = any(p.weekdays) and s.start > now()
    order by x.menu_id, p.method, s.start, p.created_at, p.id
    on conflict (menu_id, method, pickup_start) do update
      set plan_id = excluded.plan_id, capacity = excluded.capacity, status = 'open'
      where offers.plan_id is distinct from excluded.plan_id`;
}

async function setDishes(tx: TransactionSql, planId: string, providerId: string, menuIds: string[]): Promise<void> {
  await tx`delete from plan_menus where plan_id = ${planId}`;
  await tx`insert into plan_menus (plan_id, menu_id)
    select ${planId}, id from menus where id = any(${menuIds}::uuid[]) and provider_id = ${providerId}`;
}

/** Returns null if a plan with the ID is already there. Offers are made later, by makeOffers */
export async function insertPlan(tx: TransactionSql, providerId: string, { menuIds, ...fields }: PlanFields, id: string = crypto.randomUUID()): Promise<string | null> {
  const [added] = await tx<{ id: string }[]>`insert into plans ${tx({ ...fields, id, providerId })} on conflict (id) do nothing returning id`;
  if (added) await setDishes(tx, id, providerId, menuIds);
  return added?.id ?? null;
}

/** Adds a plan, or changes the one with the ID. Returns false if the shop has no such plan */
export async function savePlan(shop: Shop, id: string | null, plan: PlanFields): Promise<boolean> {
  const { menuIds, ...fields } = plan;
  const saved = await db().begin(async (tx) => {
    if (id === null) return (await insertPlan(tx, shop.providerId, plan)) !== null;
    const [row] = await tx<{ id: string }[]>`update plans set ${tx(fields)}
          where id = ${id} and provider_id = ${shop.providerId} and status <> 'deleted' returning id`;
    if (!row) return false;
    await setDishes(tx, id, shop.providerId, menuIds);
    return true;
  });
  if (saved) await makeOffers(shop.providerId);
  return saved;
}

export async function setPlanStatus(shop: Shop, id: string, status: "active" | "stopped" | "deleted"): Promise<boolean> {
  const rows = await db()`update plans set status = ${status}
    where id = ${id} and provider_id = ${shop.providerId} and status <> 'deleted' returning id`;
  if (rows.length > 0) await makeOffers(shop.providerId);
  return rows.length > 0;
}

export type Fee = { areaId: string; name: string; fee: number | null };
export async function listFees(providerId: string): Promise<Fee[]> {
  return db()<Fee[]>`
    select a.id as area_id, a.name, f.fee from areas a
    left join shipping_fees f on f.area_id = a.id and f.provider_id = ${providerId} order by a.id`;
}
/** null stops the delivery to the area */
export async function saveFee(shop: Shop, areaId: string, fee: number | null): Promise<void> {
  if (fee === null) await db()`delete from shipping_fees where provider_id = ${shop.providerId} and area_id = ${areaId}`;
  else await db()`insert into shipping_fees (provider_id, area_id, fee) select ${shop.providerId}, id, ${fee} from areas where id = ${areaId}
    on conflict (provider_id, area_id) do update set fee = excluded.fee`;
}

export type Closure = { id: string; fromDate: DateString; toDate: DateString; /** Orders to hand over on these days */ orders: number };
export async function listClosures(providerId: string): Promise<Closure[]> {
  return db()<Closure[]>`
    select c.id, c.from_date::text as from_date, c.to_date::text as to_date, (
      select count(*)::integer from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
      where m.provider_id = c.provider_id and r.status in ('valid', 'on_sale')
        and (o.pickup_start at time zone 'Asia/Tokyo')::date between c.from_date and c.to_date) as orders
    from closures c where provider_id = ${providerId} and to_date >= (now() at time zone 'Asia/Tokyo')::date
    order by from_date`;
}
export async function addClosure(shop: Shop, fromDate: DateString, toDate: DateString): Promise<void> {
  await db()`insert into closures ${db()({ providerId: shop.providerId, fromDate, toDate })}`;
}
export async function removeClosure(shop: Shop, id: string): Promise<void> {
  await db()`delete from closures where id = ${id} and provider_id = ${shop.providerId}`;
}
