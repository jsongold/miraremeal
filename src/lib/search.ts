import { addDays } from "./dates";
import { EFFORTS } from "./options";
import { canPlace } from "./planner";
import type { Cuisine, DateString, Level, MealKind, Offer } from "./types";

// Search conditions and sorting. The URL holds the conditions, so going back keeps them.

export type SearchSettings = {
  days: number; prices: number[]; minutes: number[]; kcals: number[]; proteins: number[]; salts: number[];
};

export const SORTS = ["ease", "price", "protein", "kcal", "salt"] as const;
export const FOODS: readonly (MealKind | Cuisine)[] = ["meat", "fish", "vegetable", "japanese", "western"];
const LEVELS: readonly Level[] = [1, 2, 3, 4];
export const STORAGES: readonly Offer["storageId"][] = ["ambient", "chilled", "frozen"];
export const TEXT_MAX = 50;
/** Conditions that fewer people need */
export const DETAILS = ["effort", "minutes", "storage", "kcal", "protein", "salt"] as const;

/** null and an empty list mean no filter. An item matches a list if it matches any value in it */
export type SearchQuery = {
  text: string;
  /** Main ingredients and cuisines together, so meat and japanese lists both */
  kind: (MealKind | Cuisine)[];
  level: Level[];
  effort: (typeof EFFORTS)[number] | null;
  storage: Offer["storageId"] | null;
  /** price, minutes, kcal and salt are upper limits, protein is a lower limit */
  price: number | null;
  minutes: number | null;
  kcal: number | null;
  protein: number | null;
  salt: number | null;
  sort: (typeof SORTS)[number];
};

export const NO_CONDITIONS: SearchQuery = {
  text: "", kind: [], level: [], effort: null, storage: null,
  price: null, minutes: null, kcal: null, protein: null, salt: null, sort: "ease",
};

/** The days that can be searched, starting tomorrow */
export const searchDates = (today: DateString, { days }: SearchSettings) =>
  Array.from({ length: days }, (_, i) => addDays(today, i + 1));

type Params = Record<string, string | string[] | undefined>;

/**
 * Reads the conditions in the URL. Values that cannot be chosen mean no filter.
 * prices are the limits to choose from. Older links have one from the settings
 */
export function parseQuery(params: Params, settings: SearchSettings, prices: number[]): SearchQuery {
  const one = <T extends string | number>(key: keyof SearchQuery, allowed: readonly T[]): T | null =>
    allowed.find((value) => String(value) === params[key]) ?? null;
  // One value or several with commas
  const many = <T extends string | number>(key: keyof SearchQuery, allowed: readonly T[]): T[] => {
    const sent = String(params[key] ?? "").split(",");
    return allowed.filter((value) => sent.includes(String(value)));
  };
  return {
    text: typeof params.text === "string" ? params.text.trim().slice(0, TEXT_MAX) : "",
    kind: many("kind", FOODS),
    level: many("level", LEVELS),
    effort: one("effort", EFFORTS),
    storage: one("storage", STORAGES),
    price: one("price", [...prices, ...settings.prices]),
    minutes: one("minutes", settings.minutes),
    kcal: one("kcal", settings.kcals),
    protein: one("protein", settings.proteins),
    salt: one("salt", settings.salts),
    sort: one("sort", SORTS) ?? "ease",
  };
}

/** Puts only the chosen conditions in the URL */
export function queryString(query: SearchQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && String(value) !== String(NO_CONDITIONS[key as keyof SearchQuery])) params.set(key, String(value));
  }
  return params.size ? `?${params}` : "";
}

/** The conditions that the chat follows too. With more of them, few weeks could be filled */
export const chatConditions = ({ kind, level, price }: SearchQuery): SearchQuery => ({ ...NO_CONDITIONS, kind, level, price });

export const toggled = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

const plain = (text: string) => text.normalize("NFKC").toLowerCase();

const MEASURES: Record<SearchQuery["sort"], (offer: Offer) => number> = {
  ease: (o) => o.homeMinutes, price: (o) => o.price, protein: (o) => -o.protein, kcal: (o) => o.kcal, salt: (o) => o.salt,
};

/** Whether the name of the dish or the shop has every word */
export function matchesText(text: string, { name, providerName }: Pick<Offer, "name" | "providerName">): boolean {
  const own = plain(`${name} ${providerName}`);
  return plain(text).split(/\s+/).filter(Boolean).every((word) => own.includes(word));
}

/** Lists the matches, keeping only the earliest offer of each dish on the menu */
export function searchOffers(query: SearchQuery, offers: Offer[], dates: DateString[]): Offer[] {
  const within = (value: number, limit: number | null) => limit === null || value <= limit;
  const found = new Map<string, Offer>();
  for (const offer of offers) {
    if (
      (query.level.length > 0 && !query.level.includes(offer.level)) ||
      (query.kind.length > 0 && !query.kind.some((kind) => kind === offer.kind || kind === offer.cuisine)) ||
      (query.storage !== null && offer.storageId !== query.storage) ||
      !within(offer.price, query.price) || !within(offer.homeMinutes, query.minutes) ||
      !within(offer.kcal, query.kcal) || !within(offer.salt, query.salt) ||
      (query.protein !== null && offer.protein < query.protein) ||
      !matchesText(query.text, offer) || !dates.some((date) => canPlace(offer, date))
    ) continue;
    const earlier = found.get(offer.menuId);
    if (!earlier || offer.pickupStart < earlier.pickupStart) found.set(offer.menuId, offer);
  }
  const measure = MEASURES[query.sort];
  return [...found.values()].sort((a, b) =>
    measure(a) - measure(b) || b.level - a.level || a.price - b.price || (a.menuId < b.menuId ? -1 : 1));
}
