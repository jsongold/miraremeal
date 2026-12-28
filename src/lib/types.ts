// Types shared by the UI, the services and the database.

export type NutritionGoal = "balance" | "protein" | "salt" | "kcal";
export type MealKind = "meat" | "fish" | "vegetable";
export type Cuisine = "japanese" | "western";
export type MealTime = "lunch" | "dinner";

/** Day of the week. 0 is Monday, 6 is Sunday */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A date in Japan time, in the form "2027-01-04" */
export type DateString = string;

/** email is null until the person signs up */
export type User = { id: string; email: string | null };

/** Work at home. An ID in the efforts table */
export type Effort = "none" | "heat" | "cook";
/** What to prioritize. ease means less work */
export type Priority = "price" | "quality" | "ease";
export type Method = "pickup" | "delivery";

export type Preferences = {
  areaId: string;
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  /** The highest price of one meal, without delivery (yen) */
  mealBudget: number;
  /** Upper limit for work at home */
  maxEffort: Effort;
  /** Anything not listed is normal */
  priorities: Priority[];
  excludedAllergens: string[];
  nutritionGoal: NutritionGoal;
  /** How to receive fresh meals */
  freshMethod: Method;
  suggestionsEnabled: boolean;
};

export type Allergen = { id: string; name: string; required: boolean };
export type Area = { id: string; name: string };
export type EffortOption = { id: Effort; name: string };

/** Processing level, from 1 (prepped) to 4 (fresh). The UI never shows the number */
export type Level = 1 | 2 | 3 | 4;
export type LevelOption = { id: Level; name: string; description: string };
/** Role within a meal. A set is a full meal by itself */
export type DishRole = "main" | "side" | "staple" | "set";

/** Something that can be reserved: an item with its receiving time and deadlines (a row of offer_details) */
export type Offer = {
  id: string;
  menuId: string;
  level: Level;
  role: DishRole;
  method: Method;
  /** Work at home in minutes */
  homeMinutes: number;
  needsCooking: boolean;
  cookingSteps: string[];
  storageId: "ambient" | "chilled" | "frozen";
  remaining: number;
  /** Fee per delivery. 0 for pickup */
  shippingFee: number;
  name: string;
  kind: MealKind;
  cuisine: Cuisine | null;
  price: number;
  image: string | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  salt: number;
  allergens: string[];
  providerId: string;
  providerName: string;
  pickupDate: DateString;
  mealTime: MealTime;
  pickupStart: Date;
  pickupEnd: Date;
  consumeBy: Date;
  orderDeadline: Date;
};

/** Search conditions chosen in the search panel */
export type PanelConditions = {
  mode: "plan" | "items";
  lunchDays: Weekday[];
  dinnerDays: Weekday[];
  /** The highest price of one meal or one item, without delivery (yen) */
  budget: number;
  kind: MealKind | Cuisine | "any";
  goal: NutritionGoal;
  maxEffort: Effort;
  priorities: Priority[];
  /** any prefers the saved method for fresh meals. registered uses only the saved method (for suggestions) */
  method: Method | "any" | "registered";
};

/** What to loosen, and how many more it finds */
export type Loosening =
  | { type: "effort"; effort: Effort; count: number }
  | { type: "method"; count: number };

/** What the person tapped. likes and avoids hold menu IDs. No levels means any */
export type Taste = { likes: string[]; avoids: string[]; levels: Level[]; fat: "light" | "rich" | null };

/** Conditions for building a plan. Whatever the panel lacks comes from the preferences. Older rows have no taste */
export type SearchConditions = PanelConditions & Pick<Preferences, "freshMethod"> & { taste?: Taste };

/** Settings for building plans (planning:<name> in settings) */
export type PlanningRules = {
  /** How the 100 points of a meal are split */
  weights: { kind: number; nutrition: number; history: number; novelty: number; tradeoff: number };
  /** Weights for splitting tradeoff into price, quality and ease */
  normalWeight: number;
  priorityWeight: number;
  /** How many dishes per role to use in combinations */
  shortlist: number;
  /** Most shops in a week */
  maxProviders: number;
  /** Most meals with frozen dishes in a week */
  maxFrozen: number;
  /** Only factors at least this many points above the average are shown as the reason */
  minReasonPoints: number;
};

/** Which meal */
export type MealSlot = { date: DateString; mealTime: MealTime };
/** One meal. dishes starts with the main or the full meal */
export type Meal = MealSlot & { dishes: Offer[] };

/** Why it was chosen */
export type ReasonCode = "kind" | "nutrition" | Priority;

/** A meal in a proposal. price is the price when proposed */
export type PlanMeal = Meal & { price: number; score: number; reason: ReasonCode | null };

export type PlanStatus = "proposed" | "superseded" | "dismissed";

/** A change the user made. found is false if no meal could change within the conditions */
export type PlanChange = MealSlot & { priceDiff: number; minutesDiff: number };
export type PlanNotice =
  | { action: Priority; found: false }
  /** movedFrom is set when the meal moved from there to its slot. swapped tells whether another meal went back. dish is the removed one */
  | ({ action: Priority | "edit" | "remove"; found: true; movedFrom?: MealSlot; swapped?: boolean; dish?: string } & PlanChange)
  | { action: "save" | "unsave" };

/** A proposed plan. suggestion is the weekly suggestion, panel is the result of a panel search */
export type Plan = {
  proposalId: string;
  /** Stays the same across versions */
  groupId: string;
  source: "suggestion" | "panel";
  status: PlanStatus;
  weekStart: DateString;
  conditions: SearchConditions;
  meals: PlanMeal[];
  shipping: number;
  /** Total with delivery */
  total: number;
  /** How many of the wanted meals are missing */
  missing: number;
  /** How many meals are hidden because the shop stopped offering a dish */
  gone: number;
  /** A dish now costs more or less than when it was proposed, even if the total is the same */
  repriced: boolean;
  saved: boolean;
  /** The result of the last action */
  notice: PlanNotice | null;
};

export type ItemResults = {
  conditions: PanelConditions;
  weekStart: DateString;
  offers: Offer[];
};

/** Why meals are missing. overBudget, noOffer and noVariety add up to missing */
export type Shortage = {
  missing: number;
  overBudget: number;
  /** The lowest price of a meal that fills more, and how many. Suggestions never push a bigger budget. Not in older rows */
  raise?: { budget: number; count: number } | null;
  extraBudget?: number | null;
  noOffer: number;
  noVariety: number;
  /** Other conditions that would add meals if loosened. Not used for suggestions */
  loosenings?: Loosening[];
  /** Most shops in a week */
  maxProviders: number;
};

/** One-tap kinds of week */
export type QuickWeek = "busy" | "save" | "light";

/** What a hint changed in the suggestion. count is the number of meals that are new or different */
export type PlanDiff = { count: number; priceDiff: number; minutesDiff: number };

/** Why an item did not go into the suggestion */
export type CartProblem =
  | "excluded" | "unavailable" | "conditions" | "week" | "main" | "already"
  | "budget" | "providers" | "repeat" | "frozen" | "stock";

/** The meals chosen when proposed. The text stays the same even if a shop stops offering them */
export type Picked = { count: number; meals: MealTime[] };

/** When no item was found, how to find some */
export type ItemsHint =
  | { type: "budget"; price: number }
  | { type: "kind"; count: number }
  | Loosening
  | { type: "none" };

/**
 * A chat entry. Text and cards in time order.
 * excluded holds allergen names in the chosen language.
 * System text is not stored, only its data. The text is written in the chosen language when shown (entryText).
 */
export type ChatEntry = { id: string; createdAt: Date } & (
  | { role: "user"; kind: "text"; body: string }
  | { role: "user"; kind: "request"; conditions: PanelConditions; week: QuickWeek | null }
  | { role: "user"; kind: "tune"; by: Priority }
  | { role: "user"; kind: "cart"; name: string }
  | { role: "system"; kind: "guide" }
  | {
      role: "system"; kind: "proposal"; plan: Plan; picked: Picked; excluded: string[]; shortage: Shortage | null;
      /** Only the last entry of a proposal shows its card, so an update moves the card down */
      latest: boolean;
      /** Set when a hint updated an earlier suggestion */
      change: PlanDiff | null;
      /** The item a hint put in */
      placed: (MealSlot & { name: string }) | null;
      /** Items put in earlier that no longer fit */
      leftOut: string[];
    }
  | { role: "system"; kind: "not-tuned" }
  | { role: "system"; kind: "not-placed"; name: string; problem: CartProblem }
  | { role: "system"; kind: "items"; results: ItemResults; count: number; excluded: string[] }
  | { role: "system"; kind: "no-result"; hint: Shortage | ItemsHint; excluded: string[] }
);
