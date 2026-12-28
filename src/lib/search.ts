import { addDays } from "./dates";
import { EFFORTS, PANEL_METHODS } from "./options";
import { canEat } from "./planner";
import type { DateString, Level, MealTime, Offer, PanelConditions } from "./types";

// Search conditions and sorting. The URL holds the conditions, so going back keeps them.

export type SearchSettings = {
  days: number; prices: number[]; minutes: number[]; kcals: number[]; proteins: number[]; salts: number[];
};

export const SORTS = ["ease", "price", "protein", "kcal", "salt"] as const;
export const MEAL_TIMES: readonly MealTime[] = ["lunch", "dinner"];
export const STORAGES: readonly Offer["storageId"][] = ["ambient", "chilled", "frozen"];
const TEXT_MAX = 50;

/** null means no filter */
export type SearchQuery = {
  text: string;
  level: Level | null;
  date: DateString | null;
  meal: MealTime | null;
  effort: (typeof EFFORTS)[number] | null;
  storage: Offer["storageId"] | null;
  method: (typeof PANEL_METHODS)[number];
  /** price, minutes, kcal and salt are upper limits, protein is a lower limit */
  price: number | null;
  minutes: number | null;
  kcal: number | null;
  protein: number | null;
  salt: number | null;
  sort: (typeof SORTS)[number];
};

export const NO_CONDITIONS: SearchQuery = {
  text: "", level: null, date: null, meal: null, effort: null, storage: null, method: "any",
  price: null, minutes: null, kcal: null, protein: null, salt: null, sort: "ease",
};

/** The days that can be searched, starting tomorrow */
export const searchDates = (today: DateString, { days }: SearchSettings) =>
  Array.from({ length: days }, (_, i) => addDays(today, i + 1));

type Params = Record<string, string | string[] | undefined>;

/** Reads the conditions in the URL. Values that cannot be chosen mean no filter */
export function parseQuery(params: Params, settings: SearchSettings, today: DateString): SearchQuery {
  const one = <T extends string | number>(key: keyof SearchQuery, allowed: readonly T[]): T | null =>
    allowed.find((value) => String(value) === params[key]) ?? null;
  return {
    text: typeof params.text === "string" ? params.text.trim().slice(0, TEXT_MAX) : "",
    level: one<Level>("level", [1, 2, 3, 4]),
    date: one("date", searchDates(today, settings)),
    meal: one("meal", MEAL_TIMES),
    effort: one("effort", EFFORTS),
    storage: one("storage", STORAGES),
    method: one("method", PANEL_METHODS) ?? "any",
    price: one("price", settings.prices),
    minutes: one("minutes", settings.minutes),
    kcal: one("kcal", settings.kcals),
    protein: one("protein", settings.proteins),
    salt: one("salt", settings.salts),
    sort: one("sort", SORTS) ?? "ease",
  };
}

/**
 * The conditions of a Chat search that Search also has. It has no weekly budget, no kind of food and no list of days,
 * so those are left out. The price is the highest choice within the budget per item.
 */
export function queryFrom(conditions: PanelConditions, { prices }: Pick<SearchSettings, "prices">): SearchQuery {
  const { mode, budget, lunchDays, dinnerDays, maxEffort, method, goal, priorities } = conditions;
  return {
    ...NO_CONDITIONS,
    meal: dinnerDays.length === 0 ? "lunch" : lunchDays.length === 0 ? "dinner" : null,
    // The highest limit filters nothing
    effort: maxEffort === EFFORTS.at(-1) ? null : maxEffort,
    method: method === "registered" ? "any" : method,
    price: mode === "items" ? prices.findLast((price) => price <= budget) ?? null : null,
    sort: goal !== "balance" ? goal : priorities.includes("price") ? "price" : "ease",
  };
}

/** Puts only the chosen conditions in the URL */
export function queryString(query: SearchQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== NO_CONDITIONS[key as keyof SearchQuery]) params.set(key, String(value));
  }
  return params.size ? `?${params}` : "";
}

const plain = (text: string) => text.normalize("NFKC").toLowerCase();

const MEASURES: Record<SearchQuery["sort"], (offer: Offer) => number> = {
  ease: (o) => o.homeMinutes, price: (o) => o.price, protein: (o) => -o.protein, kcal: (o) => o.kcal, salt: (o) => o.salt,
};

/** Lists the matches, keeping only the earliest offer of each dish on the menu */
export function searchOffers(query: SearchQuery, offers: Offer[], dates: DateString[]): Offer[] {
  const slots = (query.date ? [query.date] : dates).flatMap((date) =>
    (query.meal ? [query.meal] : MEAL_TIMES).map((mealTime) => ({ date, mealTime })));
  const words = plain(query.text).split(/\s+/).filter(Boolean);
  const within = (value: number, limit: number | null) => limit === null || value <= limit;
  const found = new Map<string, Offer>();
  for (const offer of offers) {
    const name = plain(`${offer.name} ${offer.providerName}`);
    if (
      (query.level !== null && offer.level !== query.level) ||
      (query.storage !== null && offer.storageId !== query.storage) ||
      !within(offer.price, query.price) || !within(offer.homeMinutes, query.minutes) ||
      !within(offer.kcal, query.kcal) || !within(offer.salt, query.salt) ||
      (query.protein !== null && offer.protein < query.protein) ||
      !words.every((word) => name.includes(word)) || !slots.some((slot) => canEat(offer, slot))
    ) continue;
    const earlier = found.get(offer.menuId);
    if (!earlier || offer.pickupStart < earlier.pickupStart) found.set(offer.menuId, offer);
  }
  const measure = MEASURES[query.sort];
  return [...found.values()].sort((a, b) =>
    measure(a) - measure(b) || b.level - a.level || a.price - b.price || (a.menuId < b.menuId ? -1 : 1));
}
