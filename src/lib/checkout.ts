import { jstDate } from "./dates";
import { isOpen, type Right } from "./order-views";
import { mealPrice, sameSlot, shippingOf } from "./planner";
import type { MealSlot, Offer, Plan } from "./types";

// 購入の確認。注文する直前に、今の在庫、価格、締め切り、アレルゲンを確かめ直す（OD-04、PR-02）。

export type DishProblem = "excluded" | "closed" | "soldOut" | "area";
export type ReviewLine = MealSlot & { dish: Offer; problem: DishProblem | null };

/** 同じお店から、同じ配送か、同じ時刻の店舗受取で受け取る品 */
export type ReviewGroup = {
  key: string;
  providerName: string;
  method: Offer["method"];
  start: Date;
  end: Date;
  /** 店舗受取なら 0 */
  shipping: number;
  lines: ReviewLine[];
};

export type Review = {
  groups: ReviewGroup[];
  subtotal: number;
  shipping: number;
  total: number;
  /** 提案したときの合計。今の合計と違えば、新しい版で確認し直す */
  proposedTotal: number;
  changed: boolean;
  /** 注文できない品がある */
  blocked: boolean;
  deadline: Date | null;
  /** 同じ日の同じ昼夜に、もう注文してある食事（PN-07） */
  duplicates: MealSlot[];
  needsAddress: boolean;
};

export function reviewPlan(plan: Plan, checks: {
  excludedAllergens: string[];
  /** 今の受取エリアで受け取れない品の id */
  outOfArea: Set<string>;
  rights: Right[];
  now: Date;
}): Review {
  const { excludedAllergens, outOfArea, rights, now } = checks;
  const { meals } = plan;
  const dishes = meals.flatMap((meal) => meal.dishes);
  const used = Map.groupBy(dishes, (d) => d.id);
  const problemOf = (dish: Offer): DishProblem | null =>
    dish.allergens.some((id) => excludedAllergens.includes(id)) ? "excluded"
    : dish.orderDeadline <= now ? "closed"
    : dish.remaining < used.get(dish.id)!.length ? "soldOut"
    : outOfArea.has(dish.id) ? "area"
    : null;

  const lines = meals.flatMap(({ date, mealTime, dishes: of }) =>
    of.map((dish): ReviewLine => ({ date, mealTime, dish, problem: problemOf(dish) })));
  // 配送は、送料の数え方と同じく、お店と日ごとに1回とする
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
    // 高くなった品と安くなった品が打ち消し合っても、変わったとみなす
    changed: plan.gone > 0 || shipping !== plan.shipping || meals.some((meal) => mealPrice(meal) !== meal.price),
    blocked: lines.some((l) => l.problem !== null),
    deadline: dishes.length === 0 ? null : new Date(Math.min(...dishes.map((d) => d.orderDeadline.getTime()))),
    duplicates: meals.filter((meal) => rights.some((r) => isOpen(r) && sameSlot(r, meal)))
      .map(({ date, mealTime }) => ({ date, mealTime })),
    needsAddress: dishes.some((d) => d.method === "delivery"),
  };
}
