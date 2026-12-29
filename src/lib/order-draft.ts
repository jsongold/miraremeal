import "server-only";
import { randomUUID } from "node:crypto";
import { addDays, jstDate, mondayOf, weekdayOf } from "./dates";
import { db } from "./db";
import { fromStored, type Stored } from "./budget";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, getOffers } from "./offers";
import { canEat, mealPrice, misfitOf, sameSlot, shippingOf, wantedSlots, weekStock } from "./planner";
import { addVersion, insertProposal } from "./proposals";
import { getLikedItems, getLikes, type LikedItem } from "./saved";
import { getPanelSettings } from "./settings";
import type { DateString, Meal, MealSlot, Offer, Preferences, SearchConditions } from "./types";

// The week being put together in Orders. It is one proposal with conditions.draft, so that the order review works on it
// like on any plan. Its dishes are chosen among the liked ones, but a like and the week never change each other.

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
/** back is what undo goes to afterwards. Without it, that is the order before this change */
type Next = Pick<Draft, "weekStart" | "conditions" | "meals"> & { reprice?: boolean; back?: string | null | undefined };
type Row = { proposalId: string; groupId: string; version: number; weekStart: DateString; conditions: Stored<SearchConditions>; shipping: number };

/** noDay means that no liked dish fits an empty day */
export type DraftFailure = "stale" | "unavailable" | "noDay";

const isExtra = ({ role }: Offer) => role === "side" || role === "staple";
const menusOf = (meals: Meal[]) => meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId));

// Read ---------------------------------------------------------------------

const currentRow = (userId: string, sql: Pick<ReturnType<typeof db>, "unsafe"> = db()) => sql.unsafe<Row[]>(`
  select id as proposal_id, group_id, version, week_start::text as week_start, conditions, shipping from proposals
  where user_id = $1 and status = 'proposed' and conditions ->> 'draft' = 'true'
  order by created_at desc, id limit 1`, [userId]);

/** The current order, or an earlier version of it */
async function readDraft(userId: string, locale: Locale, version?: string): Promise<(Draft & Pick<Row, "groupId">) | null> {
  const [row] = version === undefined ? await currentRow(userId) : await db()<Row[]>`
    select id as proposal_id, group_id, version, week_start::text as week_start, conditions, shipping from proposals
    where id = ${version} and user_id = ${userId} and conditions ->> 'draft' = 'true'`;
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
    ...row, conditions: fromStored(row.conditions, (await getPanelSettings()).budgets.plan), meals, prices: new Map(lines.map((l) => [l.menuId, l.price])),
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
  /** How many dishes the shops stopped offering since they were put in */
  gone: number;
  liked: LikedItem[];
  canUndo: boolean;
  subtotal: number;
  shipping: number;
};

/** An order that was emptied has no week of its own */
const isStarted = (draft: Draft | null): draft is Draft => draft !== null && draft.meals.length + draft.gone.length > 0;
const firstWeek = (now: Date) => addDays(mondayOf(jstDate(now)), 7);
const weeksFrom = (now: Date) => Array.from({ length: WEEKS_AHEAD }, (_, i) => addDays(firstWeek(now), 7 * i));
const key = ({ date, mealTime }: MealSlot) => `${date} ${mealTime === "lunch" ? 0 : 1}`;

/** Every day and mealtime of the week */
export const allSlots = (weekStart: DateString): MealSlot[] =>
  wantedSlots({ lunchDays: [0, 1, 2, 3, 4, 5, 6], dinnerDays: [0, 1, 2, 3, 4, 5, 6] }, weekStart);

export async function getDraft(userId: string, prefs: Preferences, locale: Locale, now = new Date()): Promise<OrderDraft> {
  let draft = await readDraft(userId, locale);
  // A week that has begun moves to the next one that can be ordered
  if (isStarted(draft) && draft.weekStart < firstWeek(now)) {
    await setWeek(userId, prefs, draft.weekStart, now);
    draft = await readDraft(userId, locale);
  }
  // A dish that can also be received the way the person now wants stays, received that way
  if (draft?.meals.some((meal) => meal.dishes.some((dish) => misfitOf(dish, prefs) === "receive"))) {
    await refit(userId, prefs, now);
    draft = await readDraft(userId, locale);
  }
  const liked = await getLikedItems(userId, prefs, locale, now);
  const meals = draft?.meals ?? [];
  const weekStart = isStarted(draft) ? draft.weekStart
    : pickWeek(await findPickable(prefs, now), liked.map((item) => item.menuId), prefs, now);
  const wanted = wantedSlots(prefs, weekStart);
  const others = meals.filter((meal) => !wanted.some((slot) => sameSlot(slot, meal)));
  return {
    proposalId: meals.length > 0 ? draft!.proposalId : null, weekStart, canUndo: draft?.conditions.previous !== undefined, weeks: weeksFrom(now), meals, gone: draft?.gone.length ?? 0, liked,
    slots: [...wanted, ...others.map(({ date, mealTime }) => ({ date, mealTime }))].sort((a, b) => (key(a) < key(b) ? -1 : 1)),
    subtotal: meals.reduce((sum, meal) => sum + mealPrice(meal), 0), shipping: shippingOf(meals),
  };
}

// Write --------------------------------------------------------------------

/** Stores a change as a new version. If something else changed the order meanwhile, decides again on the new one */
async function change(
  userId: string, now: Date, decide: (draft: Draft | null) => Next | DraftFailure | null | Promise<Next | DraftFailure | null>,
): Promise<DraftFailure | null> {
  for (let i = 0; i < ATTEMPTS; i++) {
    const draft = await readDraft(userId, DEFAULT_LOCALE);
    const next = await decide(draft);
    if (next === null || typeof next === "string") return next;
    const stored = await db().begin(async (tx) => {
      // One change at a time per user, also when there is no order yet
      await tx`select from profiles where id = ${userId} for update`;
      const [current] = await currentRow(userId, tx);
      if (current?.proposalId !== draft?.proposalId) return false;

      const { weekStart, reprice } = next;
      const conditions = { ...next.conditions, previous: "back" in next ? next.back : draft?.proposalId ?? null };
      const meals = next.meals.filter((meal) => meal.dishes.length > 0).map((meal) =>
        ({ ...meal, price: mealPrice(meal), score: 0, reason: null }));
      let shipping = shippingOf(meals);
      // The order review reports what the shops changed, so an unchanged delivery keeps its old fee
      if (draft && !reprice && shippingOf(draft.meals) === shipping) ({ shipping } = draft);
      const version = { groupId: current?.groupId ?? randomUUID(), source: "panel", weekStart, conditions, meals, shipping } as const;
      if (current) await addVersion(tx, userId, now, current.proposalId, version);
      else if (meals.length > 0) await insertProposal(tx, userId, now, { ...version, version: 1, savedAt: null });
      if (draft && !reprice && meals.length > 0) {
        const [created] = await currentRow(userId, tx);
        for (const [menuId, price] of draft.prices) {
          await tx`
            update proposal_lines l set price = ${price} from offers o
            where l.proposal_id = ${created!.proposalId} and o.id = l.offer_id and o.menu_id = ${menuId} and l.price <> ${price}`;
        }
      }

      return true;
    });
    if (stored) return null;
  }
  return "stale";
}

/** Everything that can be ordered for the coming weeks. Work at home does not count, because the person picked the dishes */
const findPickable = (prefs: Preferences, now: Date) =>
  findOffers(prefs, { maxEffort: "cook" },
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
  goal: prefs.nutritionGoal, maxEffort: prefs.maxEffort, priorities: prefs.priorities, draft: true,
});

/** Finds the offer of a dish for a slot. Without one for that day it is another offer, which the order review reports */
type Seat = (menuId: string, slot: MealSlot, now?: Offer) => Offer | undefined;
const seatIn = (offers: Offer[], weekStart: DateString): Seat => {
  const stock = weekStock(offers, weekStart);
  return (menuId, slot, held) => (held && canEat(held, slot) ? held : undefined)
    ?? stock.find((o) => o.menuId === menuId && canEat(o, slot))
    ?? held ?? stock.find((o) => o.menuId === menuId) ?? offers.find((o) => o.menuId === menuId);
};

/** Adds a dish to a slot, also one that is there already. Sides and staples come last */
function put(meals: Meal[], dish: Offer, { date, mealTime }: MealSlot): Meal[] {
  const slot = { date, mealTime };
  const there = meals.find((meal) => sameSlot(meal, slot))?.dishes ?? [];
  const dishes = [...there, dish].sort((a, b) => Number(isExtra(a)) - Number(isExtra(b)));
  return [...meals.filter((meal) => !sameSlot(meal, slot)), { ...slot, dishes }];
}

type Edit = { draft: Pick<Draft, "weekStart" | "meals"> & { conditions: SearchConditions }; offers: Offer[]; seat: Seat };

async function edit(
  userId: string, prefs: Preferences, now: Date, likes: string[], work: (edit: Edit) => Meal[] | DraftFailure | null,
  { weekStart }: { weekStart?: DateString } = {},
): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, (draft) => {
    const week = (isStarted(draft) ? draft.weekStart : weekStart) ?? pickWeek(offers, likes, prefs, now);
    const conditions = conditionsOf(prefs);
    const meals = work({ draft: { weekStart: week, meals: draft?.meals ?? [], conditions }, offers, seat: seatIn(offers, week) });
    return meals === null || typeof meals === "string" ? meals : { weekStart: week, conditions, meals };
  });
}

const inWeek = (slot: MealSlot, weekStart: DateString) => slot.date >= weekStart && slot.date < addDays(weekStart, 7);

/** Adds one of a liked dish, or of one that is in the week, to a day. There is no limit, and the order review checks the stock */
export async function placeDish(
  userId: string, prefs: Preferences, menuId: string, to: MealSlot, now = new Date(),
): Promise<DraftFailure | null> {
  const likes = await getLikes(userId);
  return edit(userId, prefs, now, likes, ({ draft: { weekStart, meals }, seat }) => {
    if (!inWeek(to, weekStart) || ![...likes, ...menusOf(meals)].includes(menuId)) return "stale";
    const dish = seat(menuId, to);
    return dish ? put(meals, dish, to) : "unavailable";
  }, { weekStart: mondayOf(to.date) });
}

/** Moves everything on a day to another one, and swaps it with what is there */
export async function moveDay(
  userId: string, prefs: Preferences, from: MealSlot, to: MealSlot, now = new Date(),
): Promise<DraftFailure | null> {
  return edit(userId, prefs, now, [], ({ draft: { weekStart, meals }, seat }) => {
    if (sameSlot(from, to) || !inWeek(to, weekStart) || !meals.some((meal) => sameSlot(meal, from))) return "stale";
    const reseat = (meal: Meal, { date, mealTime }: MealSlot): Meal =>
      ({ date, mealTime, dishes: meal.dishes.map((dish) => seat(dish.menuId, { date, mealTime }, dish)!) });
    return meals.map((meal) => (sameSlot(meal, from) ? reseat(meal, to) : sameSlot(meal, to) ? reseat(meal, from) : meal));
  });
}

/** Empties a day, or takes one of a dish from it */
export const takeOff = (userId: string, from: MealSlot, menuId?: string, now = new Date()) =>
  change(userId, now, (draft) => {
    const day = draft?.meals.find((meal) => sameSlot(meal, from));
    const last = day?.dishes.findLastIndex((dish) => dish.menuId === menuId);
    if (!draft || !day || (menuId !== undefined && last === -1)) return "stale";
    const left = menuId === undefined ? [] : day.dishes.filter((_, i) => i !== last);
    return { ...draft, meals: draft.meals.map((meal) => (meal === day ? { ...day, dishes: left } : meal)) };
  });

/** Puts liked dishes that are not in the week on its empty days, each only once. Sides and staples are left to the person */
export async function fillWeek(userId: string, prefs: Preferences, now = new Date()): Promise<DraftFailure | null> {
  const likes = await getLikes(userId);
  return edit(userId, prefs, now, likes, ({ draft: { weekStart, meals, conditions }, offers }) => {
    const stock = weekStock(offers, weekStart);
    const slots = wantedSlots(conditions, weekStart).filter((slot) => !meals.some((meal) => sameSlot(meal, slot)));
    const choices = likes.filter((id) => !menusOf(meals).includes(id)).map((menuId) => {
      const own = stock.filter((o) => o.menuId === menuId && !isExtra(o));
      return { own, days: slots.filter((slot) => own.some((o) => canEat(o, slot))) };
    // The dishes with the fewest days choose first
    }).sort((a, b) => a.days.length - b.days.length);
    let filled = meals;
    for (const { own, days } of choices) {
      const slot = days.find((day) => !filled.some((meal) => sameSlot(meal, day)));
      if (slot) filled = put(filled, own.find((o) => canEat(o, slot))!, slot);
    }
    return filled === meals ? "noDay" : filled;
  });
}

/** Moves the whole order to another week, on the same weekdays. A week that can no longer be ordered gives the next one */
export async function setWeek(
  userId: string, prefs: Preferences, weekStart: DateString, now = new Date(),
): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, (draft) => {
    if (!isStarted(draft)) return null;
    const isOpen = weeksFrom(now).includes(weekStart);
    const week = isOpen ? weekStart : pickWeek(offers, menusOf(draft.meals), prefs, now);
    const seat = seatIn(offers, week);
    const meals = draft.meals.map(({ date, mealTime, dishes }): Meal => {
      const slot = { date: addDays(week, weekdayOf(date)), mealTime };
      return { ...slot, dishes: dishes.map((dish) => seat(dish.menuId, slot, week === draft.weekStart ? dish : undefined) ?? dish) };
    });
    // Leaving a week that has begun is not a change of the person
    return { weekStart: week, conditions: conditionsOf(prefs), meals, ...(!isOpen && { back: draft.conditions.previous }) };
  });
}

/** Changes dishes that cannot be received as the person wants to the same dish received that way, where there is one */
async function refit(userId: string, prefs: Preferences, now: Date): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, (draft) => {
    if (!draft) return null;
    const stock = weekStock(offers, draft.weekStart);
    let changed = false;
    const meals = draft.meals.map((meal) => ({ ...meal, dishes: meal.dishes.map((dish) => {
      const other = misfitOf(dish, prefs) === "receive" && stock.find((o) => o.menuId === dish.menuId && canEat(o, meal));
      changed ||= Boolean(other);
      return other || dish;
    }) }));
    return changed ? { ...draft, meals, back: draft.conditions.previous } : null;
  });
}

/**
 * Takes the last change back, one more each time. Dishes the shops stopped do not come back,
 * and dishes of a week that can no longer be ordered come back on the same weekdays of one that can.
 */
export async function undo(userId: string, prefs: Preferences, now = new Date()): Promise<DraftFailure | null> {
  const offers = await findPickable(prefs, now);
  return change(userId, now, async (draft) => {
    const version = draft?.conditions.previous;
    if (!draft || version === undefined) return "stale";
    const target = version === null ? null : await readDraft(userId, DEFAULT_LOCALE, version);
    if (!target) return { ...draft, meals: [], back: undefined };
    const isOpen = weeksFrom(now).includes(target.weekStart);
    const week = isOpen ? target.weekStart : pickWeek(offers, menusOf(target.meals), prefs, now);
    const seat = seatIn(offers, week);
    const meals = target.meals.map(({ date, mealTime, dishes }): Meal => {
      const slot = { date: addDays(week, weekdayOf(date)), mealTime };
      return { ...slot, dishes: dishes.flatMap((dish) => seat(dish.menuId, slot, isOpen ? dish : undefined) ?? []) };
    });
    return { weekStart: week, conditions: conditionsOf(prefs), meals, back: target.conditions.previous };
  });
}

/** Accepts the current prices and fees */
export const repriceDraft = (userId: string, now = new Date()) =>
  change(userId, now, (draft) => draft && { ...draft, reprice: true, back: draft.conditions.previous });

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
  return edit(userId, prefs, now, [], ({ draft, offers }) => {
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
