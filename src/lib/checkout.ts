import { jstDate } from "./dates";
import { isOpen, type Right } from "./order-views";
import { canEat, mealPrice, type Misfit, misfitOf, sameSlot, shippingOf } from "./planner";
import type { MealSlot, Offer, Plan, Preferences } from "./types";

// Order review. Checks stock, prices, deadlines, allergens and the receiving condition again right before ordering (OD-04, PR-02).

/** day means it cannot be eaten on the day it was moved to */
export type DishProblem = Misfit | "day" | "closed" | "soldOut" | "area";
export type ReviewLine = MealSlot & { dish: Offer; problem: DishProblem | null };

/** Dishes from one shop that arrive in the same delivery or are picked up at the same time */
export type ReviewGroup = {
  key: string;
  providerName: string;
  method: Offer["method"];
  start: Date;
  end: Date;
  /** 0 for pickup */
  shipping: number;
  lines: ReviewLine[];
};

export type Review = {
  groups: ReviewGroup[];
  subtotal: number;
  shipping: number;
  total: number;
  /** The total when proposed. If it differs from the current total, the user reviews a new version */
  proposedTotal: number;
  changed: boolean;
  /** Some dishes cannot be ordered */
  blocked: boolean;
  deadline: Date | null;
  /** Meals already ordered for the same day and mealtime (PN-07) */
  duplicates: MealSlot[];
  needsAddress: boolean;
};

export function reviewPlan(plan: Plan, checks: Pick<Preferences, "excludedAllergens" | "receive"> & {
  /** IDs of dishes that cannot be received in the current area */
  outOfArea: Set<string>;
  rights: Right[];
  now: Date;
}): Review {
  const { outOfArea, rights, now } = checks;
  const { meals } = plan;
  const dishes = meals.flatMap((meal) => meal.dishes);
  const used = Map.groupBy(dishes, (d) => d.id);
  const problemOf = (dish: Offer, slot: MealSlot): DishProblem | null =>
    misfitOf(dish, checks) ?? (!canEat(dish, slot) ? "day"
    : dish.orderDeadline <= now ? "closed"
    : dish.remaining < used.get(dish.id)!.length ? "soldOut"
    : outOfArea.has(dish.id) ? "area"
    : null);

  const lines = meals.flatMap(({ date, mealTime, dishes: of }) =>
    of.map((dish): ReviewLine => ({ date, mealTime, dish, problem: problemOf(dish, { date, mealTime }) })));
  // Count one delivery per shop and day, the same way as the delivery fee
  const byReceiving = Map.groupBy(lines, ({ dish }) =>
    `${dish.providerId} ${dish.method} ${dish.method === "delivery" ? jstDate(dish.pickupStart) : dish.pickupStart.toISOString()}`);
  const groups = [...byReceiving].map(([key, of]): ReviewGroup => {
    const { providerName, method, shippingFee } = of[0]!.dish;
    return {
      key, providerName, method, lines: of, shipping: method === "delivery" ? shippingFee : 0,
      start: new Date(Math.min(...of.map((l) => l.dish.pickupStart.getTime()))),
      end: new Date(Math.max(...of.map((l) => l.dish.pickupEnd.getTime()))),
    };
  }).sort((a, b) => a.start.getTime() - b.start.getTime());

  const subtotal = meals.reduce((sum, meal) => sum + mealPrice(meal), 0);
  const shipping = shippingOf(meals);
  return {
    groups, subtotal, shipping, total: subtotal + shipping, proposedTotal: plan.total,
    // Changed even if some dishes went up and others went down by the same amount
    changed: plan.gone > 0 || plan.repriced || shipping !== plan.shipping,
    blocked: lines.some((l) => l.problem !== null),
    deadline: dishes.length === 0 ? null : new Date(Math.min(...dishes.map((d) => d.orderDeadline.getTime()))),
    duplicates: meals.filter((meal) => rights.some((r) => isOpen(r) && sameSlot(r, meal)))
      .map(({ date, mealTime }) => ({ date, mealTime })),
    needsAddress: dishes.some((d) => d.method === "delivery"),
  };
}
