import { addDays, mondayOf } from "./dates";
import type { DateString, MealSlot, Offer, Plan } from "./types";

// Orders の見せ方。食べる日、受け取る日、カレンダーに分ける。

export const RIGHT_STATUSES = ["valid", "shipped", "on_sale", "received", "sold", "expired", "refunded"] as const;
export type RightStatus = (typeof RIGHT_STATUSES)[number];
/** これから食べる品の状態 */
const OPEN: readonly RightStatus[] = ["valid", "shipped", "on_sale"];

/** 注文したときの商品の内容 */
export type RightItem = Pick<
  Offer,
  "name" | "price" | "image" | "level" | "method" | "homeMinutes" | "needsCooking" | "cookingSteps" | "storageId"
  | "kcal" | "protein" | "salt" | "providerName" | "pickupStart" | "pickupEnd" | "consumeBy"
>;

/** 受取権。1品につき1つ */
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

/** 食べる日ごと。週、日、食事の順に分ける */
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

/** 受け取る日ごと。同じお店から同じ時刻に受け取る品をまとめる */
export function byReceiving(rights: Right[]): Right[][] {
  return groupsBy(rights, ({ item }) => `${item.pickupStart.toISOString()} ${item.method} ${item.providerName}`)
    .sort((a, b) => a[0]!.item.pickupStart.getTime() - b[0]!.item.pickupStart.getTime());
}

// 保存中 --------------------------------------------------------------------

/** 今は注文できない食事の数。お店が提供をやめた品のある食事も数える */
export function closedMeals(plan: Plan, excludedAllergens: string[], now: Date): number {
  return plan.gone + plan.meals.filter((meal) => meal.dishes.some((d) =>
    d.orderDeadline <= now || d.remaining <= 0 || d.allergens.some((id) => excludedAllergens.includes(id)))).length;
}

// カレンダー ------------------------------------------------------------------

/** "2027-01" の形 */
export type Month = string;
export const monthOf = (date: DateString): Month => date.slice(0, 7);

export function addMonths(month: Month, count: number): Month {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** 見られるのは、今月の前後1年 */
const MONTHS_SHOWN = 12;
export function parseMonth(text: unknown, today: DateString): Month {
  const now = monthOf(today);
  if (typeof text !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return now;
  return text < addMonths(now, -MONTHS_SHOWN) || text > addMonths(now, MONTHS_SHOWN) ? now : text;
}

/** その月の日。月曜から始まるように、月の外は null で埋める */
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
  /** 受取権なら注文した品、保存中なら提案 */
  right: Right | null;
  proposalId: string | null;
  deadline: Date | null;
};

/** 注文した品と、保存中の献立のこれからの食事を、日ごとにまとめる */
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
  // 注文した品を先に、その中では昼を先に見せる
  const lateness = (entry: CalendarEntry) => Number(entry.mealTime === "dinner");
  return Map.groupBy([...ordered.sort((a, b) => lateness(a) - lateness(b)), ...kept], (entry) => entry.date);
}
