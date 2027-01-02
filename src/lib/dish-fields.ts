import type { DishRole, Level, MealKind } from "./types";

// What a shop writes about a dish, and what is needed before it can be sold. Used by the forms, the chat and the server.

export const NUTRIENTS = ["kcal", "protein", "fat", "carbs", "salt"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export const KINDS = ["meat", "fish", "vegetable"] as const satisfies MealKind[];
export const LEVELS = [1, 2, 3, 4] as const satisfies Level[];
export const ROLES = ["main", "side", "staple", "set"] as const satisfies DishRole[];
export const STORAGES = ["ambient", "chilled", "frozen"] as const;
export const DATE_TYPES = ["use_by", "best_before"] as const;

export type DishFields = {
  name: string;
  kind: MealKind | null;
  level: Level | null;
  role: DishRole | null;
  price: number | null;
  grams: number | null;
  dailyCount: number | null;
  image: string | null;
  ingredients: string | null;
  allergens: string[];
  /** The shop looked at the allergens and says they are right */
  allergensConfirmed: boolean;
  measured: Nutrient[];
  storageId: (typeof STORAGES)[number] | null;
  dateType: (typeof DATE_TYPES)[number];
  homeMinutes: number;
  /** How long it can be eaten, from when it can first be received */
  consumeHours: number | null;
  needsCooking: boolean;
  cookingSteps: string[];
} & Record<Nutrient, number | null>;

export type DishStatus = "draft" | "published" | "stopped";
export type Dish = DishFields & { id: string; status: DishStatus };

export const EMPTY_DISH: DishFields = {
  name: "", kind: null, level: null, role: null, price: null, grams: null, dailyCount: null, image: null,
  ingredients: null, allergens: [], allergensConfirmed: false, kcal: null, protein: null, fat: null, carbs: null,
  salt: null, measured: [], storageId: null, dateType: "use_by", homeMinutes: 0, consumeHours: null, needsCooking: false, cookingSteps: [],
};

export type Missing = "name" | "kind" | "level" | "role" | "price" | "grams" | "dailyCount" | "ingredients" | "allergens"
  | "nutrition" | "storageId" | "consumeHours" | "cookingSteps";

/** What still has to be filled in before the dish can be sold */
export function missingOf(dish: DishFields): Missing[] {
  const empty = (["kind", "level", "role", "price", "grams", "dailyCount", "storageId", "consumeHours"] as const).filter((f) => dish[f] === null);
  return [
    ...(dish.name ? [] : ["name" as const]), ...empty,
    ...(dish.ingredients ? [] : ["ingredients" as const]),
    ...(dish.allergensConfirmed ? [] : ["allergens" as const]),
    ...(NUTRIENTS.every((n) => dish[n] !== null) ? [] : ["nutrition" as const]),
    ...(dish.needsCooking && dish.cookingSteps.length === 0 ? ["cookingSteps" as const] : []),
  ];
}

const MAX: Record<"price" | "grams" | "dailyCount" | "homeMinutes" | "consumeHours" | Nutrient, number> = {
  price: 100_000, grams: 10_000, dailyCount: 1_000, homeMinutes: 600, consumeHours: 24 * 365, kcal: 5_000, protein: 500, fat: 500, carbs: 500, salt: 50,
};
const WHOLE = ["price", "grams", "dailyCount", "homeMinutes", "consumeHours", "kcal"];

/** Checks values from outside. Returns the fields that are wrong, or the changes to store */
export function parseDish(input: unknown, allergenIds: readonly string[]): { dish: Partial<DishFields> } | { wrong: string[] } {
  if (typeof input !== "object" || input === null) return { wrong: ["name"] };
  const dish: Record<string, unknown> = {};
  const wrong: string[] = [];
  const oneOf: Record<string, readonly unknown[]> = {
    kind: KINDS, level: LEVELS, role: ROLES, storageId: STORAGES,
  };
  const some = (list: readonly unknown[], value: unknown) => Array.isArray(value) && value.every((v) => list.includes(v));
  for (const [field, value] of Object.entries(input)) {
    const ok = field === "name" ? typeof value === "string" && value.trim() !== "" && value.length <= 40
      : field in MAX ? (value === null && field !== "homeMinutes") || (typeof value === "number" && Number.isFinite(value)
        && value >= (["price", "grams", "consumeHours"].includes(field) ? 1 : 0) && value <= MAX[field as keyof typeof MAX]
        && (!WHOLE.includes(field) || Number.isInteger(value)))
      : field in oneOf ? value === null || oneOf[field]!.includes(value)
      : field === "image" ? value === null || (typeof value === "string" && /^\/photos\/[0-9a-f-]{36}$/.test(value))
      : field === "dateType" ? DATE_TYPES.includes(value as never)
      : field === "ingredients" ? value === null || (typeof value === "string" && value.length <= 1000)
      : field === "allergens" ? some(allergenIds, value)
      : field === "measured" ? some(NUTRIENTS, value)
      : field === "cookingSteps" ? Array.isArray(value) && value.length <= 10 && value.every((v) => typeof v === "string" && v.length <= 200)
      : field === "allergensConfirmed" || field === "needsCooking" ? typeof value === "boolean"
      : false;
    if (!ok) wrong.push(field);
    else if (field === "name" || field === "ingredients") dish[field] = (value as string | null)?.trim() || null;
    else if (field === "cookingSteps") dish[field] = (value as string[]).map((v) => v.trim()).filter(Boolean);
    else if (Array.isArray(value)) dish[field] = [...new Set(value)];
    else dish[field] = value;
  }
  return wrong.length > 0 ? { wrong } : { dish: dish as Partial<DishFields> };
}
