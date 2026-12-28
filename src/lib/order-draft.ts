import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, jstDate, mondayOf, weekdayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, getOffers } from "./offers";
import { MAX_SERVINGS } from "./options";
import { canEat, mealPrice, sameSlot, shippingOf, wantedSlots, weekStock } from "./planner";
import { addVersion, insertProposal } from "./proposals";
import { getSavedItems, type SavedItem } from "./saved";
import type { DateString, Meal, MealSlot, Offer, Preferences, SearchConditions } from "./types";

// The order being put together in Orders. Dishes without a day are in saved_items. Dishes on a day are in one
// proposal with conditions.draft, so that the order review works on it like on any plan. A dish can be picked several
// times. Each serving is in only one of them, and a list of menu IDs names a menu once per serving.

const WEEKS_AHEAD = 4;
const ATTEMPTS = 5;

type Draft = {
  proposalId: string;
  weekStart: DateString;
  conditions: SearchConditions;
  shipping: number;
  meals: Meal[];
  /** Prices when put in, by menu */
  prices: Map<string, number>;
  /** Menus the shops stopped offering */
  gone: string[];
};
/** What a change leaves. Servings that lose their day wait without one, except those in forget */
type Next = Pick<Draft, "weekStart" | "conditions" | "meals"> & { forget?: string[]; reprice?: boolean };
type Row = { proposalId: string; groupId: string; version: number; weekStart: DateString; conditions: SearchConditions; shipping: number };

export type DraftFailure = "stale" | "unavailable";

const isExtra = ({ role }: Offer) => role === "side" || role === "staple";
/** The list without one entry for each of the others */
function minus(list: string[], others: string[]): string[] {
  const left = [...list];
  for (const id of others) if (left.includes(id)) left.splice(left.indexOf(id), 1);
  return left;
}
const menusOf = (meals: Meal[]) => meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId));

// Read ---------------------------------------------------------------------

const currentRow = (userId: string, sql: Pick<ReturnType<typeof db>, "unsafe"> = db()) => sql.unsafe<Row[]>(`
  select id as proposal_id, group_id, version, week_start::text as week_start, conditions, shipping from proposals
  where user_id = $1 and status = 'proposed' and conditions ->> 'draft' = 'true'
  order by created_at desc, id limit 1`, [userId]);

/** The servings without a day, oldest first */
async function readWaiting(userId: string, sql: Pick<ReturnType<typeof db>, "unsafe"> = db()): Promise<string[]> {
  const rows = await sql.unsafe<{ menuId: string }[]>(`
    select menu_id from saved_items, generate_series(1, quantity)
    where user_id = $1 order by created_at, menu_id`, [userId]);
  return rows.map((row) => row.menuId);
}

async function readDraft(userId: string, locale: Locale): Promise<(Draft & Pick<Row, "groupId">) | null> {
  const [row] = await currentRow(userId);
  if (!row) return null;
  const lines = await db()<(MealSlot & { offerId: string; menuId: string; price: number })[]>`
    select l.offer_id, o.menu_id, l.price, l.eat_date::text as date, l.meal_time
    from proposal_lines l join offers o on o.id = l.offer_id where l.proposal_id = ${row.proposalId}
    order by l.eat_date, l.meal_time = 'dinner', l.position`;
  const offers = new Map((await getOffers(lines.map((l) => l.offerId), locale)).map((o) => [o.id, o]));
  const meals = [...Map.groupBy(lines, (l) => `${l.date} ${l.mealTime}`).values()].flatMap((own): Meal[] => {
    const dishes = own.flatMap((l) => offers.get(l.offerId) ?? []);
    return dishes.length === 0 ? [] : [{ date: own[0]!.date, mealTime: own[0]!.mealTime, dishes }];
  });
  return {
    ...row, meals, prices: new Map(lines.map((l) => [l.menuId, l.price])),
    gone: lines.filter((l) => !offers.has(l.offerId)).map((l) => l.menuId),
  };
}

export type OrderDraft = {
  /** The version to review. null while no dish has a day */
  proposalId: string | null;
  weekStart: DateString;
  /** The weeks it can be ordered for */
  weeks: DateString[];
  /** The days to eat from the preferences, and the others that have a dish, earliest first */
  slots: MealSlot[];
  meals: Meal[];
  undecided: SavedItem[];
  subtotal: number;
  shipping: number;
};

const firstWeek = (now: Date) => addDays(mondayOf(jstDate(now)), 7);
const weeksFrom = (now: Date) => Array.from({ length: WEEKS_AHEAD }, (_, i) => addDays(firstWeek(now), 7 * i));
const key = ({ date, mealTime }: MealSlot) => `${date} ${mealTime === "lunch" ? 0 : 1}`;

/** Every day and mealtime of the week */
export const allSlots = (weekStart: DateString): MealSlot[] =>
  wantedSlots({ lunchDays: [0, 1, 2, 3, 4, 5, 6], dinnerDays: [0, 1, 2, 3, 4, 5, 6] }, weekStart);

export async function getDraft(userId: string, prefs: Preferences, locale: Locale, now = new Date()): Promise<OrderDraft> {
  let draft = await readDraft(userId, locale);
  // Dishes that are gone lose their day, and a week that has begun moves to the next one that can be ordered
  if (draft && (draft.gone.length > 0 || draft.weekStart < firstWeek(now))) {
    await setWeek(userId, prefs, draft.weekStart, now);
    draft = await readDraft(userId, locale);
  }
  const undecided = await getSavedItems(userId, prefs, locale, now);
  const meals = draft?.meals ?? [];
  const weekStart = draft?.weekStart
    ?? pickWeek(await findPickable(prefs, now), undecided.map((item) => item.menuId), prefs, now);
  const wanted = wantedSlots(prefs, weekStart);
  const others = meals.filter((meal) => !wanted.some((slot) => sameSlot(slot, meal)));
  return {
    proposalId: draft?.proposalId ?? null, weekStart, weeks: weeksFrom(now), meals, undecided,
    slots: [...wanted, ...others.map(({ date, mealTime }) => ({ date, mealTime }))].sort((a, b) => (key(a) < key(b) ? -1 : 1)),
    subtotal: meals.reduce((sum, meal) => sum + mealPrice(meal), 0), shipping: shippingOf(meals),
  };
}

export type PickedMenu = { menuId: string; price: number; count: number };

/** Every dish in the order at the current price. count is its servings, with and without a day */
export async function getPickedMenus(userId: string, sql: Pick<ReturnType<typeof db>, "unsafe"> = db()): Promise<PickedMenu[]> {
  return sql.unsafe<PickedMenu[]>(`
    select m.id as menu_id, m.price, sum(p.quantity)::int as count from (
      select menu_id, quantity from saved_items where user_id = $1
      union all
      select o.menu_id, 1 from proposal_lines l join offers o on o.id = l.offer_id
      where l.proposal_id = (select id from proposals
        where user_id = $1 and status = 'proposed' and conditions ->> 'draft' = 'true'
        order by created_at desc, id limit 1)
    ) p join menus m on m.id = p.menu_id
    group by m.id order by m.id`, [userId]);
}

export const countDishes = (picked: PickedMenu[]) => picked.reduce((sum, { count }) => sum + count, 0);

// Write --------------------------------------------------------------------

const lock = (tx: TransactionSql, userId: string) => tx`select from profiles where id = ${userId} for update`;

/** Stores a change as a new version. If something else changed the order meanwhile, decides again on the new one */
async function change(
  userId: string, now: Date, decide: (draft: Draft | null, waiting: string[]) => Next | DraftFailure | null,
): Promise<DraftFailure | null> {
  for (let i = 0; i < ATTEMPTS; i++) {
    const [draft, waiting] = await Promise.all([readDraft(userId, DEFAULT_LOCALE), readWaiting(userId)]);
    const next = decide(draft, waiting);
    if (next === null || typeof next === "string") return next;
    const stored = await db().begin(async (tx) => {
      // One change at a time per user, also when there is no order yet
      await lock(tx, userId);
      const [current] = await currentRow(userId, tx);
      if (current?.proposalId !== draft?.proposalId || (await readWaiting(userId, tx)).join() !== waiting.join()) return false;

      const { weekStart, conditions, reprice, forget = [] } = next;
      const meals = next.meals.filter((meal) => meal.dishes.length > 0).map((meal) =>
        ({ ...meal, price: mealPrice(meal), score: 0, reason: null }));
      let shipping = shippingOf(meals);
      // The order review reports what the shops changed, so an unchanged delivery keeps its old fee
      if (draft && !reprice && shippingOf(draft.meals) === shipping) ({ shipping } = draft);
      const version = { groupId: current?.groupId ?? randomUUID(), source: "panel", weekStart, conditions, meals, shipping } as const;
      if (current && meals.length > 0) await addVersion(tx, userId, now, current.proposalId, version);
      else if (current) await tx`update proposals set status = 'superseded' where id = ${current.proposalId}`;
      else if (meals.length > 0) await insertProposal(tx, userId, now, { ...version, version: 1, savedAt: null });
      if (draft && !reprice && meals.length > 0) {
        const [created] = await currentRow(userId, tx);
        for (const [menuId, price] of draft.prices) {
          await tx`
            update proposal_lines l set price = ${price} from offers o
            where l.proposal_id = ${created!.proposalId} and o.id = l.offer_id and o.menu_id = ${menuId} and l.price <> ${price}`;
        }
      }

      // Whatever had no day or had one, and has none now, waits
      const before = [...waiting, ...menusOf(draft?.meals ?? []), ...(draft?.gone ?? [])];
      const left = Map.groupBy(minus(before, [...menusOf(meals), ...forget]), (id) => id);
      const ids = [...left.keys()];
      await tx`delete from saved_items where user_id = ${userId} and menu_id <> all(${ids}::uuid[])`;
      await tx`
        insert into saved_items (user_id, menu_id, quantity)
        select ${userId}, * from unnest(${ids}::uuid[], ${ids.map((id) => Math.min(left.get(id)!.length, MAX_SERVINGS))}::int[])
        on conflict (user_id, menu_id) do update set quantity = excluded.quantity`;
      return true;
    });
    if (stored) return null;
  }
  return "stale";
}

/** Adds a serving, waiting for a day. full means there are as many as allowed, and unavailable that no shop has the dish */
export async function pick(userId: string, menuId: string): Promise<"full" | "unavailable" | null> {
  return db().begin(async (tx) => {
    await lock(tx, userId);
    if (((await getPickedMenus(userId, tx)).find((dish) => dish.menuId === menuId)?.count ?? 0) >= MAX_SERVINGS) return "full";
    const added = await tx`
      insert into saved_items (user_id, menu_id)
      select ${userId}, id from menus where id = ${menuId} and status = 'published'
      on conflict (user_id, menu_id) do update set quantity = saved_items.quantity + 1 returning 1`;
    return added.length > 0 ? null : "unavailable";
  });
}

/**
 * Takes one serving out of the order: the one on the slot, or with null one that waits.
 * Without a place it is one that waits if there is any, or else the one on the latest day.
 */
export async function unpick(
  userId: string, menuId: string, from?: MealSlot | null, now = new Date(),
): Promise<DraftFailure | null> {
  if (!from) {
    const taken = await db().begin(async (tx) => {
      await lock(tx, userId);
      const fewer = await tx`
        update saved_items set quantity = quantity - 1
        where user_id = ${userId} and menu_id = ${menuId} and quantity > 1 returning 1`;
      return fewer.length > 0
        || (await tx`delete from saved_items where user_id = ${userId} and menu_id = ${menuId} returning 1`).length > 0;
    });
    if (taken) return null;
    if (from === null) return "stale";
  }
  return change(userId, now, (draft) => {
    const at = from ?? draft?.meals.findLast((meal) => has(meal, menuId));
    if (draft && at && draft.meals.some((meal) => sameSlot(meal, at) && has(meal, menuId))) {
      return { ...draft, meals: without(draft.meals, menuId, at), forget: [menuId] };
    }
    return from ? "stale" : null;
  });
}

const has = (meal: Meal, menuId: string) => meal.dishes.some((dish) => dish.menuId === menuId);

const without = (meals: Meal[], menuId: string, from: MealSlot) =>
  meals.map((meal) => (sameSlot(meal, from) ? { ...meal, dishes: meal.dishes.filter((dish) => dish.menuId !== menuId) } : meal))
    .filter((meal) => meal.dishes.length > 0);

/** Everything that can be ordered for the coming weeks. Work at home does not count, because the person picked the dishes */
const findPickable = (prefs: Preferences, now: Date) =>
  findOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: prefs.freshMethod },
    addDays(firstWeek(now), -7), addDays(firstWeek(now), 7 * WEEKS_AHEAD), now, DEFAULT_LOCALE);

/** The first week in which the most of the dishes can be eaten on a wanted day */
function pickWeek(offers: Offer[], menuIds: string[], prefs: Preferences, now: Date): DateString {
  const count = (week: DateString) => {
    const stock = weekStock(offers, week);
    const slots = wantedSlots(prefs, week);
    // Without dishes, the week with the most days that anything can be ordered for
    return menuIds.length === 0 ? slots.filter((slot) => stock.some((o) => canEat(o, slot))).length
      : menuIds.filter((id) => stock.some((o) => o.menuId === id && slots.some((slot) => canEat(o, slot)))).length;
  };
  const counts = weeksFrom(now).map((week) => ({ week, count: count(week) }));
  return counts.reduce((best, next) => (next.count > best.count ? next : best)).week;
}

const conditionsOf = (prefs: Preferences): SearchConditions => ({
  mode: "plan", lunchDays: prefs.lunchDays, dinnerDays: prefs.dinnerDays, budget: prefs.mealBudget, kinds: [],
  goal: prefs.nutritionGoal, maxEffort: prefs.maxEffort, priorities: prefs.priorities, method: "any",
  freshMethod: prefs.freshMethod, draft: true,
});

/** Finds the offer of a dish for a slot. Without one for that day it is another offer, which the order review reports */
type Seat = (menuId: string, slot: MealSlot, now?: Offer) => Offer | undefined;
const seatIn = (offers: Offer[], weekStart: DateString): Seat => {
  const stock = weekStock(offers, weekStart);
  return (menuId, slot, held) => (held && canEat(held, slot) ? held : undefined)
    ?? stock.find((o) => o.menuId === menuId && canEat(o, slot))
    ?? held ?? stock.find((o) => o.menuId === menuId) ?? offers.find((o) => o.menuId === menuId);
};

/** Puts a dish on a slot. A main or full meal takes the place of the one there, sides and staples join it, each only once */
function put(meals: Meal[], dish: Offer, { date, mealTime }: MealSlot): Meal[] {
  const slot = { date, mealTime };
  const there = meals.find((meal) => sameSlot(meal, slot))?.dishes ?? [];
  const dishes = isExtra(dish) ? [...there.filter((d) => d.menuId !== dish.menuId), dish] : [dish, ...there.filter(isExtra)];
  return [...meals.filter((meal) => !sameSlot(meal, slot)), { ...slot, dishes }];
}

/** waiting is the servings without a day, oldest first */
type Edit = { waiting: string[]; draft: Pick<Draft, "weekStart" | "meals"> & { conditions: SearchConditions }; offers: Offer[]; seat: Seat };

async function edit(
  userId: string, prefs: Preferences, now: Date, work: (edit: Edit) => Meal[] | DraftFailure,
  { weekStart }: { weekStart?: DateString } = {},
): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, (draft, waiting) => {
    const week = draft?.weekStart ?? weekStart ?? pickWeek(offers, waiting, prefs, now);
    const conditions = conditionsOf(prefs);
    const meals = work({ waiting, draft: { weekStart: week, meals: draft?.meals ?? [], conditions }, offers, seat: seatIn(offers, week) });
    return typeof meals === "string" ? meals : { weekStart: week, conditions, meals };
  });
}

const inWeek = (slot: MealSlot, weekStart: DateString) => slot.date >= weekStart && slot.date < addDays(weekStart, 7);

/** Gives a waiting dish a day. The one there loses its day */
export async function placeDish(
  userId: string, prefs: Preferences, menuId: string, to: MealSlot, now = new Date(),
): Promise<DraftFailure | null> {
  return edit(userId, prefs, now, ({ waiting, draft: { weekStart, meals }, seat }) => {
    if (!inWeek(to, weekStart) || !waiting.includes(menuId)) return "stale";
    const dish = seat(menuId, to);
    return dish ? put(meals, dish, to) : "unavailable";
  }, { weekStart: mondayOf(to.date) });
}

/** Moves everything on a day to another one, and swaps it with what is there */
export async function moveDay(
  userId: string, prefs: Preferences, from: MealSlot, to: MealSlot, now = new Date(),
): Promise<DraftFailure | null> {
  return edit(userId, prefs, now, ({ draft: { weekStart, meals }, seat }) => {
    if (sameSlot(from, to) || !inWeek(to, weekStart) || !meals.some((meal) => sameSlot(meal, from))) return "stale";
    const reseat = (meal: Meal, { date, mealTime }: MealSlot): Meal =>
      ({ date, mealTime, dishes: meal.dishes.map((dish) => seat(dish.menuId, { date, mealTime }, dish)!) });
    return meals.map((meal) => (sameSlot(meal, from) ? reseat(meal, to) : sameSlot(meal, to) ? reseat(meal, from) : meal));
  });
}

/** Takes the day from a dish. It stays in the order */
export const unplace = (userId: string, menuId: string, from: MealSlot, now = new Date()) =>
  change(userId, now, (draft) =>
    draft?.meals.some((meal) => sameSlot(meal, from) && has(meal, menuId))
      ? { ...draft, meals: without(draft.meals, menuId, from) } : "stale");

/** Gives every dish without a day one it can be eaten on, wanted days first. A dish that fits no free day keeps waiting */
export async function placeAll(userId: string, prefs: Preferences, now = new Date()): Promise<DraftFailure | null> {
  return edit(userId, prefs, now, ({ waiting, draft: { weekStart, meals, conditions }, offers }) =>
    fill(meals, waiting, weekStart, conditions, offers));
}

function fill(meals: Meal[], menuIds: string[], weekStart: DateString, days: SearchConditions, offers: Offer[]): Meal[] {
  const stock = weekStock(offers, weekStart);
  const wanted = wantedSlots(days, weekStart);
  const slots = [...wanted, ...allSlots(weekStart).filter((slot) => !wanted.some((other) => sameSlot(other, slot)))];
  const choices = menuIds.map((menuId) => {
    const own = stock.filter((o) => o.menuId === menuId);
    return { own, extra: own.some(isExtra), days: slots.filter((slot) => own.some((o) => canEat(o, slot))) };
  // The dishes with the fewest days choose first, and sides after the mains they go with
  }).sort((a, b) => Number(a.extra) - Number(b.extra) || a.days.length - b.days.length);
  let filled = meals;
  for (const { own, extra, days: possible } of choices) {
    const at = (slot: MealSlot) => filled.find((meal) => sameSlot(meal, slot))?.dishes ?? [];
    const role = own[0]?.role;
    const slot = extra
      ? possible.find((s) => at(s)[0]?.role === "main" && !at(s).some((d) => d.role === role)) ?? possible.find((s) => !at(s).some((d) => d.menuId === own[0]!.menuId))
      : possible.find((s) => at(s).every(isExtra));
    if (slot) filled = put(filled, own.find((o) => canEat(o, slot))!, slot);
  }
  return filled;
}

/** Moves the whole order to another week, on the same weekdays. A week that can no longer be ordered gives the next one */
export async function setWeek(
  userId: string, prefs: Preferences, weekStart: DateString, now = new Date(),
): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, (draft) => {
    if (!draft) return null;
    const week = weeksFrom(now).includes(weekStart) ? weekStart : pickWeek(offers, menusOf(draft.meals), prefs, now);
    const seat = seatIn(offers, week);
    const meals = draft.meals.map(({ date, mealTime, dishes }): Meal => {
      const slot = { date: addDays(week, weekdayOf(date)), mealTime };
      return { ...slot, dishes: dishes.map((dish) => seat(dish.menuId, slot, week === draft.weekStart ? dish : undefined) ?? dish) };
    });
    return { weekStart: week, conditions: conditionsOf(prefs), meals };
  });
}

/** Accepts the current prices and fees */
export const repriceDraft = (userId: string, now = new Date()) =>
  change(userId, now, (draft) => draft && { ...draft, reprice: true });

/**
 * Adds meals already on days, as Plan does. A meal whose main already had a day is not added again.
 * If the order is for another week the meals take the same weekdays, and a taken day gives the next free one.
 * Changes nothing if a dish cannot be ordered.
 */
export async function addPlaced(
  userId: string, prefs: Preferences, meals: { slot: MealSlot; offerIds: string[] }[], now = new Date(),
): Promise<DraftFailure | null> {
  const chosen = new Map((await getOffers(meals.flatMap((meal) => meal.offerIds), DEFAULT_LOCALE)).map((o) => [o.id, o]));
  if (meals.length === 0 || meals.some((meal) => meal.offerIds.some((id) => !chosen.has(id)))) return "unavailable";
  return edit(userId, prefs, now, ({ draft, offers }) => {
    const { weekStart, conditions } = draft;
    const stock = weekStock(offers, weekStart);
    const free = [...wantedSlots(conditions, weekStart), ...allSlots(weekStart)];
    const had = menusOf(draft.meals);
    let all = draft.meals;
    for (const { slot, offerIds } of meals) {
      const menus = offerIds.map((id) => chosen.get(id)!.menuId);
      if (!menus[0] || had.includes(menus[0])) continue;
      const at = { date: addDays(weekStart, weekdayOf(slot.date)), mealTime: slot.mealTime };
      const seats = (to: MealSlot) => menus.map((id) => stock.find((o) => o.menuId === id && canEat(o, to)));
      const to = [at, ...free].find((s) => !all.some((meal) => sameSlot(meal, s)) && seats(s).every(Boolean));
      if (!to) return "unavailable";
      all = [...all, { date: to.date, mealTime: to.mealTime, dishes: seats(to) as Offer[] }];
    }
    return all;
  }, { weekStart: meals[0] && mondayOf(meals[0].slot.date) });
}
