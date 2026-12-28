import { addDays, mondayOf } from "./dates";
import type { SavedItem } from "./saved";
import type { DateString, Meal, MealSlot, Offer, Plan } from "./types";

// How Orders is shown: by day to eat, by day to receive, and as a calendar.

export const RIGHT_STATUSES = ["valid", "shipped", "on_sale", "received", "sold", "expired", "refunded"] as const;
export type RightStatus = (typeof RIGHT_STATUSES)[number];
/** The state of a dish still to be eaten */
const OPEN: readonly RightStatus[] = ["valid", "shipped", "on_sale"];

/** The item as it was when ordered */
export type RightItem = Pick<
  Offer,
  "name" | "price" | "image" | "level" | "method" | "homeMinutes" | "needsCooking" | "cookingSteps" | "storageId"
  | "kcal" | "protein" | "salt" | "providerName" | "pickupStart" | "pickupEnd" | "consumeBy"
>;

/** The right to receive a dish. One per dish */
export type Right = MealSlot & { id: string; offerId: string; status: RightStatus; item: RightItem };

export const isOpen = (right: Right) => OPEN.includes(right.status);

const groupsBy = (rights: Right[], key: (right: Right) => string) => [...Map.groupBy(rights, key).values()];
const sum = (rights: Right[], key: "price" | "homeMinutes" | "kcal" | "protein" | "salt") =>
  rights.reduce((total, { item }) => total + item[key], 0);

export type OrderedWeek = {
  weekStart: DateString;
  days: { date: DateString; meals: Right[][]; kcal: number; protein: number; salt: number }[];
  mealCount: number;
  price: number;
  minutes: number;
};

/** By day to eat, split into weeks, days and meals */
export function byEatingDay(rights: Right[]): OrderedWeek[] {
  return groupsBy(rights, (r) => mondayOf(r.date)).map((week) => ({
    weekStart: mondayOf(week[0]!.date),
    days: groupsBy(week, (r) => r.date).map((day) => ({
      date: day[0]!.date, meals: groupsBy(day, (r) => r.mealTime),
      kcal: sum(day, "kcal"), protein: sum(day, "protein"), salt: sum(day, "salt"),
    })),
    mealCount: groupsBy(week, (r) => `${r.date} ${r.mealTime}`).length,
    price: sum(week, "price"),
    minutes: sum(week, "homeMinutes"),
  }));
}

/** By day to receive. Groups dishes received from one shop at the same time */
export function byReceiving(rights: Right[]): Right[][] {
  return groupsBy(rights, ({ item }) => `${item.pickupStart.toISOString()} ${item.method} ${item.providerName}`)
    .sort((a, b) => a[0]!.item.pickupStart.getTime() - b[0]!.item.pickupStart.getTime());
}

// Saved --------------------------------------------------------------------

/** How many meals cannot be ordered now, including those with a dish the shop no longer offers */
export function closedMeals(plan: Plan, excludedAllergens: string[], now: Date): number {
  return plan.gone + plan.meals.filter((meal) => isClosed(meal, excludedAllergens, now)).length;
}

export const isClosed = ({ dishes }: Meal, excludedAllergens: string[], now: Date): boolean =>
  dishes.some((d) =>
    d.orderDeadline <= now || d.remaining <= 0 || d.allergens.some((id) => excludedAllergens.includes(id)));

/** Nearest order deadline first. Plans with nothing left to order come last */
export function sortPlans(plans: Plan[], excludedAllergens: string[], now: Date): Plan[] {
  const deadline = (plan: Plan) => Math.min(...plan.meals.filter((meal) => !isClosed(meal, excludedAllergens, now))
    .flatMap((meal) => meal.dishes.map((d) => d.orderDeadline.getTime())));
  const at = new Map(plans.map((plan) => [plan, deadline(plan)]));
  return plans.toSorted((a, b) => (at.get(a) === at.get(b) ? 0 : at.get(a)! - at.get(b)!));
}

export const IDEA_SORTS = ["deadline", "price", "ease"] as const;
export type IdeaSort = (typeof IDEA_SORTS)[number];

/** Items that cannot be ordered now come last */
export function sortIdeas(items: SavedItem[], by: IdeaSort): SavedItem[] {
  const value = ({ price, offer }: SavedItem) =>
    by === "price" ? price : !offer ? 0 : by === "ease" ? offer.homeMinutes : offer.orderDeadline.getTime();
  return items.toSorted((a, b) => Number(!a.offer) - Number(!b.offer) || value(a) - value(b));
}

// Calendar -----------------------------------------------------------------

/** In the form "2027-01" */
export type Month = string;
export const monthOf = (date: DateString): Month => date.slice(0, 7);

export function addMonths(month: Month, count: number): Month {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** A year before and after the current month can be shown */
const MONTHS_SHOWN = 12;
export function parseMonth(text: unknown, today: DateString): Month {
  const now = monthOf(today);
  if (typeof text !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return now;
  return text < addMonths(now, -MONTHS_SHOWN) || text > addMonths(now, MONTHS_SHOWN) ? now : text;
}

/** The days of the month. Weeks start on Monday, and days outside the month are null */
export function monthDays(month: Month): (DateString | null)[] {
  const first = `${month}-01`;
  const start = mondayOf(first);
  const next = `${addMonths(month, 1)}-01`;
  const days: (DateString | null)[] = [];
  for (let date = start; date < next || days.length % 7 !== 0; date = addDays(date, 1)) {
    days.push(date < first || date >= next ? null : date);
  }
  return days;
}

export type CalendarEntry = MealSlot & {
  key: string;
  status: RightStatus | "saved";
  name: string;
  image: string | null;
  /** The ordered dish for a right, or the proposal for a saved plan */
  right: Right | null;
  proposalId: string | null;
  deadline: Date | null;
};

/** Groups ordered dishes and upcoming meals of saved plans by day */
export function calendarEntries(rights: Right[], saved: Plan[], today: DateString): Map<DateString, CalendarEntry[]> {
  const ordered = rights.map((right): CalendarEntry => ({
    key: right.id, date: right.date, mealTime: right.mealTime, status: right.status, name: right.item.name,
    image: right.item.image, right, proposalId: null, deadline: null,
  }));
  const kept = saved.flatMap((plan) => plan.meals.filter((meal) => meal.date >= today).map((meal): CalendarEntry => ({
    key: `${plan.proposalId} ${meal.date} ${meal.mealTime}`, date: meal.date, mealTime: meal.mealTime, status: "saved",
    name: meal.dishes[0]!.name, image: meal.dishes[0]!.image, right: null, proposalId: plan.proposalId,
    deadline: new Date(Math.min(...meal.dishes.map((d) => d.orderDeadline.getTime()))),
  })));
  // Ordered dishes first, and lunch before dinner within them
  const lateness = (entry: CalendarEntry) => Number(entry.mealTime === "dinner");
  return Map.groupBy([...ordered.sort((a, b) => lateness(a) - lateness(b)), ...kept], (entry) => entry.date);
}
