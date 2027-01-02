import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "./db";
import { notify } from "./inbox";
import { type Dish, type DishFields, type DishStatus, EMPTY_DISH, type Missing, missingOf } from "./dish-fields";

// The catalog of a shop. Every change is recorded, and dishes already ordered keep what they were (CG-04).

/** Who is changing it, as checked by requireShop */
export type Shop = { userId: string; providerId: string };
export type Change = { id: string; set: Partial<DishFields> & { status?: DishStatus }; /** What the person saw. Stops if it changed since */ seen?: Partial<Dish> };
export type Failure = { error: "gone" | "changed" } | { error: "incomplete"; missing: Missing[] }
  /** More than the new count are already ordered for a day */
  | { error: "ordered"; count: number };

const columns = () => db()`id, name, kind, level, role, price, grams, daily_count, image, ingredients, allergens,
  allergens_confirmed_at is not null as allergens_confirmed, kcal, protein::float8 as protein, fat::float8 as fat,
  carbs::float8 as carbs, salt::float8 as salt, measured, storage_id, date_type, home_minutes, consume_hours, needs_cooking,
  cooking_steps, status`;

export async function listDishes(providerId: string): Promise<Dish[]> {
  return db()<Dish[]>`select ${columns()} from menus where provider_id = ${providerId}
    order by status = 'stopped', status = 'published', created_at desc, id`;
}

export async function getDish(providerId: string, id: string): Promise<Dish | null> {
  const [dish] = await db()<Dish[]>`select ${columns()} from menus where provider_id = ${providerId} and id = ${id}`;
  return dish ?? null;
}

const row = (fields: Partial<DishFields> & { status?: DishStatus }) => {
  const { allergensConfirmed, ...rest } = fields;
  return { ...rest, ...(allergensConfirmed === undefined ? {} : { allergensConfirmedAt: allergensConfirmed ? new Date() : null }),
    ...(rest.measured ? { nutritionBasis: rest.measured.length === 5 ? "measured" : "estimated" } : {}) };
};

/** Returns null if a dish with the ID is already there */
export async function insertDish(tx: TransactionSql, fields: DishFields, rest: { providerId: string; status: DishStatus } & Record<string, unknown>): Promise<string | null> {
  const [added] = await tx<{ id: string }[]>`insert into menus ${tx({ ...row(fields), ...rest } as never)} on conflict (id) do nothing returning id`;
  return added?.id ?? null;
}

/** Adds drafts. A draft is never shown to buyers */
export async function addDrafts(shop: Shop, drafts: Partial<DishFields>[]): Promise<string[]> {
  return db().begin(async (tx) => {
    const ids: string[] = [];
    for (const draft of drafts) {
      ids.push((await insertDish(tx, { ...EMPTY_DISH, ...draft }, { providerId: shop.providerId, status: "draft" }))!);
    }
    return ids;
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies all changes or none, and returns an ID to undo them with.
 * New ingredients or allergens must be confirmed again, and a dish on sale can never lack anything.
 */
export async function changeDishes(
  shop: Shop, changes: Change[], source: "form" | "chat" | "undo" = "form",
): Promise<{ batchId: string } | Failure> {
  const batchId = crypto.randomUUID();
  class Stop extends Error { constructor(readonly failure: Failure) { super(failure.error); } }
  try {
    await db().begin(async (tx) => {
      // Locked in one order, so that two changes at once cannot wait for each other
      for (const { id, set, seen } of [...changes].sort((a, b) => a.id.localeCompare(b.id))) {
        const [dish] = await tx<Dish[]>`select ${columns()} from menus
          where id = ${id} and provider_id = ${shop.providerId} for update`;
        if (!dish) throw new Stop({ error: "gone" });
        const now = dish as Record<string, unknown>;
        if (seen && Object.entries(seen).some(([field, value]) => !same(now[field], value))) throw new Stop({ error: "changed" });
        const touched = (["ingredients", "allergens"] as const).some((f) => f in set && !same(set[f], dish[f]));
        const next = { ...dish, ...set, allergensConfirmed: set.allergensConfirmed ?? (dish.allergensConfirmed && !touched) };
        const edited = (Object.keys({ ...set, allergensConfirmed: 0 }) as (keyof Dish)[]).filter((f) => !same(now[f], next[f]));
        if (edited.length === 0) continue;
        if (next.status === "published" && missingOf(next).length > 0) {
          throw new Stop({ error: "incomplete", missing: missingOf(next) });
        }
        if (edited.includes("dailyCount") && next.dailyCount !== null) {
          const [most] = await tx<{ count: number }[]>`
            select count(*)::integer as count from offers o join taken_rights r on r.offer_id = o.id
            where o.menu_id = ${id} and o.pickup_start > now()
            group by (o.pickup_start at time zone 'Asia/Tokyo')::date order by 1 desc limit 1`;
          if (most && most.count > next.dailyCount) throw new Stop({ error: "ordered", count: most.count });
        }
        const pick = (from: Dish) => Object.fromEntries(edited.map((f) => [f, from[f]]));
        await tx`update menus set ${tx(row(pick(next)) as never)} where id = ${id}`;
        if (edited.includes("allergens") && dish.allergensConfirmed) await tellBuyers(tx, id, dish.allergens, next.allergens);
        await tx`insert into menu_changes ${tx({
          batchId, menuId: id, before: tx.json(pick(dish) as never), after: tx.json(pick(next) as never), source, changedBy: shop.userId,
        })}`;
      }
    });
    return { batchId };
  } catch (error) {
    if (error instanceof Stop) return error.failure;
    throw error;
  }
}

/** Tells everyone who still has the dish to eat that its allergens changed. What they ordered stays as it was */
async function tellBuyers(tx: TransactionSql, menuId: string, before: string[], after: string[]): Promise<void> {
  const allergens = await tx<{ id: string; name: string }[]>`select id, name from allergens order by sort`;
  const names = (ids: string[]) => allergens.filter((a) => ids.includes(a.id)).map((a) => a.name).join("、");
  const rights = await tx<{ id: string; userId: string; name: string }[]>`
    select r.id, r.user_id, r.item ->> 'name' as name from rights r join offers o on o.id = r.offer_id
    where o.menu_id = ${menuId} and r.status in ('valid', 'shipped', 'on_sale') and (r.item ->> 'consumeBy')::timestamptz > now()`;
  for (const { id, userId, name } of rights) await notify(tx, userId, "changed", id, { name, before: names(before), after: names(after) });
}

/** Puts back what a change replaced, unless it has been changed again since */
export async function undoChanges(shop: Shop, batchId: string): Promise<{ batchId: string } | Failure> {
  const rows = await db()<{ menuId: string; before: Partial<Dish>; after: Partial<Dish> }[]>`
    select c.menu_id, c.before, c.after from menu_changes c join menus m on m.id = c.menu_id
    where c.batch_id = ${batchId} and m.provider_id = ${shop.providerId}`;
  if (rows.length === 0) return { error: "gone" };
  return changeDishes(shop, rows.map(({ menuId, before, after }) => ({ id: menuId, set: before, seen: after })), "undo");
}
