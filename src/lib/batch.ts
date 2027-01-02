import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import { type DishFields, type DishStatus, EMPTY_DISH } from "./dish-fields";
import { insertDish } from "./dishes";
import type { PlanFields } from "./plan-fields";
import { insertPlan, makeOffers } from "./plans";
import type { ShopDetails } from "./shop";

// Adds shops and their catalog in small batches, all or nothing. What is already there is skipped, so a batch can be sent again.

export type NewShop = ShopDetails & {
  id: string; area: { id: string; name: string; en: string }; shipping: number | null; member: string | null; isSample: boolean;
};
export type NewDish = {
  id: string; shopId: string; status: DishStatus; cuisine: "japanese" | "western" | null; fields: Partial<DishFields>;
  en: { name?: string; cookingSteps?: string[] };
};
export type NewPlan = { id: string; shopId: string; plan: PlanFields };

/** Which of these shops exist, and whether they are samples */
export async function findShops(ids: string[]): Promise<Map<string, boolean>> {
  const rows = await db()<{ id: string; isSample: boolean }[]>`select id, is_sample from providers where id = any(${ids}::uuid[])`;
  return new Map(rows.map((r) => [r.id, r.isSample]));
}

/** Runs add for each one and returns the IDs of those that were new */
async function addAll<T extends { id: string }>(items: T[], add: (tx: TransactionSql, item: T) => Promise<boolean>): Promise<string[]> {
  return db().begin(async (tx) => {
    const added: string[] = [];
    for (const item of items) if (await add(tx, item)) added.push(item.id);
    return added;
  });
}

/** A real shop still has to be approved before buyers see it */
export const addShops = (shops: NewShop[]) => addAll(shops, async (tx, { area, shipping, member, ...shop }) => {
  await tx`insert into areas (id, name, name_translations) values (${area.id}, ${area.name}, ${tx.json({ en: area.en })}) on conflict (id) do nothing`;
  const added = await tx`insert into providers ${tx({ ...shop, areaId: area.id, status: shop.isSample ? "approved" : "applied" })}
    on conflict (id) do nothing returning id`;
  if (added.length === 0) return false;
  if (shipping !== null) await tx`insert into shipping_fees ${tx({ providerId: shop.id, areaId: area.id, fee: shipping })}`;
  if (member) {
    await tx`insert into profiles (email, role) values (${member}, 'provider') on conflict (email) do nothing`;
    await tx`insert into provider_members (user_id, provider_id) select id, ${shop.id} from profiles where email = ${member} on conflict do nothing`;
  }
  return true;
});

export const addDishes = (dishes: NewDish[]) => addAll(dishes, async (tx, { id, shopId, status, cuisine, fields, en }) =>
  (await insertDish(tx, { ...EMPTY_DISH, ...fields }, {
    id, providerId: shopId, status, cuisine, nameTranslations: tx.json(en.name ? { en: en.name } : {}),
    cookingStepsTranslations: tx.json(en.cookingSteps ? { en: en.cookingSteps } : {}),
  })) !== null);

export async function addPlans(plans: NewPlan[]): Promise<string[]> {
  const added = await addAll(plans, async (tx, { id, shopId, plan }) => (await insertPlan(tx, shopId, plan, id)) !== null);
  for (const shopId of new Set(plans.map((p) => p.shopId))) await makeOffers(shopId);
  return added;
}

/** Records that can normally never be deleted */
const KEPT = ["deadline_rules", "menu_changes", "ledger", "right_events"];

/**
 * Deletes sample shops with their dishes, and the plans and orders that people made with them.
 * Returns the table that still needs one of them, such as an order that also has dishes of a real shop. Nothing is deleted then.
 */
export async function removeSampleShops(ids: string[]): Promise<{ inUse: string } | null> {
  try {
    await db().begin(async (tx) => {
      for (const table of KEPT) await tx`alter table ${tx(table)} disable trigger ${tx(`${table}_append_only`)}`;
      await tx.unsafe(`
        create temporary table gone_shops on commit drop as select id from providers where is_sample and id = any('{${ids.join(",")}}'::uuid[]);
        create temporary table gone_menus on commit drop as select id from menus where provider_id in (select id from gone_shops);
        create temporary table gone_offers on commit drop as select id from offers where menu_id in (select id from gone_menus);
        create temporary table gone_rights on commit drop as select id, order_id from rights where offer_id in (select id from gone_offers);
        create temporary table gone_proposals on commit drop as select id from proposals where group_id in (
          select p.group_id from proposals p join proposal_lines l on l.proposal_id = p.id where l.offer_id in (select id from gone_offers));
        create temporary table gone_orders on commit drop as select id from orders
          where id in (select order_id from gone_rights) or proposal_id in (select id from gone_proposals);

        delete from ledger where entry_id in (select entry_id from ledger where provider_id in (select id from gone_shops)
          or order_id in (select id from gone_orders) or right_id in (select id from gone_rights));
        delete from adjustments where provider_id in (select id from gone_shops) or right_id in (select id from gone_rights);
        delete from notices where right_id in (select id from gone_rights);
        delete from right_events where right_id in (select id from gone_rights);
        update orders set listing_id = null where id in (select id from gone_orders);
        delete from listings where right_id in (select id from gone_rights);
        delete from rights where id in (select id from gone_rights);
        delete from payments where order_id in (select id from gone_orders);
        delete from manual_payments where order_id in (select id from gone_orders);
        delete from orders where id in (select id from gone_orders);
        delete from proposals where id in (select id from gone_proposals);

        delete from offers where id in (select id from gone_offers);
        delete from plan_menus where menu_id in (select id from gone_menus);
        delete from plans where provider_id in (select id from gone_shops);
        delete from saved_items where menu_id in (select id from gone_menus);
        delete from menu_changes where menu_id in (select id from gone_menus);
        delete from deadline_rules where provider_id in (select id from gone_shops);
        delete from stops where target in (select id::text from gone_shops union all select id::text from gone_menus);
        delete from menus where id in (select id from gone_menus);
        delete from photos where provider_id in (select id from gone_shops);
        delete from closures where provider_id in (select id from gone_shops);
        delete from inquiries where provider_id in (select id from gone_shops);
        delete from shipping_fees where provider_id in (select id from gone_shops);
        delete from provider_members where provider_id in (select id from gone_shops);
        delete from providers where id in (select id from gone_shops);`);
      for (const table of KEPT) await tx`alter table ${tx(table)} enable trigger ${tx(`${table}_append_only`)}`;
    });
    return null;
  } catch (error) {
    const { code, table_name: table } = error as { code?: string; table_name?: string };
    if (code === "23503" && table) return { inUse: table };
    throw error;
  }
}
