import { existsSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { addDays, jstDate, weekdayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import { type Dish, EMPTY_DISH } from "@/lib/dish-fields";
import type * as Dishes from "@/lib/dishes";
import type * as Offers from "@/lib/offers";
import { parsePlan, type PlanFields } from "@/lib/plan-fields";
import type * as Plans from "@/lib/plans";
import { resetDatabase } from "../scripts/reset";

const SHOP = { userId: "40000000-0000-4000-8000-000000000001", providerId: "10000000-0000-4000-8000-000000000001" };
const PREFS = { areaId: "sample", excludedAllergens: [] as string[], receive: [] as ("pickup" | "delivery")[] };
const TODAY = jstDate(new Date());
let db: typeof Db, dishes: typeof Dishes, plans: typeof Plans, offers: typeof Offers;
let dish: string;
const PLAN = (): PlanFields => ({
  name: "昼の受取", method: "pickup", weekdays: [1, 3], startTime: "11:30", windowMinutes: 90, cutoffDays: 2, cutoffTime: "17:00",
  place: "見本駅前", temperature: null, menuIds: [dish],
});
/** What buyers see of the dish */
const seen = async (prefs = PREFS) => (await offers.findOffers(prefs, { maxEffort: "cook" }, TODAY, addDays(TODAY, 40), new Date(), "ja"))
  .filter((o) => o.menuId === dish);

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  process.env.DATABASE_URL = url;
  ({ db } = await import("@/lib/db"));
  [dishes, plans, offers] = await Promise.all([import("@/lib/dishes"), import("@/lib/plans"), import("@/lib/offers")]);
  dish = (await dishes.addDrafts(SHOP, [{
    name: "試作弁当", kind: "meat", level: 3, role: "set", price: 850, grams: 400, dailyCount: 2, ingredients: "米、鶏肉", allergens: [],
    allergensConfirmed: true, kcal: 500, protein: 20, fat: 10, carbs: 60, salt: 2, storageId: "chilled", consumeHours: 48,
  }]))[0]!;
});
afterAll(async () => { await db?.().end(); });

it("refuses a plan that cannot be kept", () => {
  const d = (id: string, over: Partial<Dish>): Dish => ({ ...EMPTY_DISH, id, name: id, status: "published", ...over });
  const list = [d("a", { storageId: "frozen", consumeHours: 1 }), d("b", { storageId: "chilled", consumeHours: 5 })];
  const check = (over: Partial<PlanFields>) => parsePlan({ ...PLAN(), menuIds: ["b"], ...over }, list);
  expect(check({})).toHaveProperty("plan");
  expect(check({ weekdays: [], startTime: "25:00", menuIds: ["b", "other"] })).toEqual({ wrong: ["weekdays", "startTime", "menuIds"] });
  expect(check({ cutoffDays: 0, cutoffTime: "11:30" })).toEqual({ problem: "cutoffLate" });
  expect(check({ method: "delivery", temperature: "chilled", menuIds: ["a", "b"] })).toEqual({ problem: "temperatureWrong", names: ["a"] });
  expect(check({ menuIds: ["a", "b"] })).toEqual({ problem: "shortLived", names: ["a"] });
});

it("shows a dish on the chosen days with the chosen count, cutoff and place, once it is sold", async () => {
  await plans.savePlan(SHOP, null, PLAN());
  expect(await seen()).toEqual([]);
  await dishes.changeDishes(SHOP, [{ id: dish, set: { status: "published" } }]);
  const list = await seen();
  expect(list.length).toBeGreaterThanOrEqual(8);
  expect(new Set(list.map((o) => weekdayOf(o.pickupDate)))).toEqual(new Set([1, 3]));
  const [first] = list;
  expect(first).toMatchObject({ remaining: 2, method: "pickup", shippingFee: 0 });
  expect(first!.orderDeadline.toISOString()).toBe(`${addDays(first!.pickupDate, -2)}T08:00:00.000Z`);
  expect(first!.pickupEnd.toISOString()).toBe(`${first!.pickupDate}T04:00:00.000Z`);
  expect((await offers.getOfferDetails(first!.id, "ja"))!.providerAddress).toBe("見本駅前");
  // The shop confirmed that it has no allergens, so people who avoid one can have it
  expect(await seen({ ...PREFS, excludedAllergens: ["egg"] })).toHaveLength(list.length);
});

it("counts orders for the day, and keeps the daily count above them", async () => {
  const [offer] = await seen();
  const [user] = await db()<{ id: string }[]>`insert into profiles default values returning id`;
  const order = () => db()`insert into rights (user_id, offer_id, eat_date, meal_time, item)
    values (${user!.id}, ${offer!.id}, ${offer!.pickupDate}, 'lunch', '{}')`;
  await order();
  expect((await offers.getOffers([offer!.id], "ja"))[0]!.remaining).toBe(1);
  await order();
  expect((await seen()).some((o) => o.id === offer!.id)).toBe(false);
  expect(await dishes.changeDishes(SHOP, [{ id: dish, set: { dailyCount: 1 } }])).toEqual({ error: "ordered", count: 2 });
  await plans.addClosure(SHOP, offer!.pickupDate, offer!.pickupDate);
  expect((await plans.listClosures(SHOP.providerId))[0]).toMatchObject({ orders: 2 });
});

it("hides closed days, and stopped and deleted plans, and follows changes at once", async () => {
  const before = await seen();
  await plans.addClosure(SHOP, before[0]!.pickupDate, before[0]!.pickupDate);
  expect(await seen()).toHaveLength(before.length - 1);
  const [plan] = await plans.listPlans(SHOP.providerId);
  await plans.setPlanStatus(SHOP, plan!.id, "stopped");
  expect(await seen()).toEqual([]);
  await plans.setPlanStatus(SHOP, plan!.id, "active");
  await plans.savePlan(SHOP, plan!.id, { ...PLAN(), weekdays: [5], startTime: "12:00" });
  expect(new Set((await seen()).map((o) => `${weekdayOf(o.pickupDate)} ${o.pickupStart.toISOString().slice(11, 16)}`))).toEqual(new Set(["5 03:00"]));
  const other = { ...SHOP, providerId: "10000000-0000-4000-8000-000000000002" };
  expect(await plans.savePlan(other, plan!.id, PLAN())).toBe(false);
  await plans.setPlanStatus(SHOP, plan!.id, "deleted");
  expect(await seen()).toEqual([]);
  expect(await plans.setPlanStatus(SHOP, plan!.id, "active")).toBe(false);
});

it("delivers only at the right temperature and with a fee", async () => {
  await plans.savePlan(SHOP, null, { ...PLAN(), method: "delivery", place: null, temperature: "chilled" });
  expect((await seen())[0]).toMatchObject({ method: "delivery", shippingFee: 300 });
  await plans.saveFee(SHOP, "sample", null);
  expect(await seen()).toEqual([]);
  await plans.saveFee(SHOP, "sample", 450);
  expect((await seen())[0]).toMatchObject({ shippingFee: 450 });
  await dishes.changeDishes(SHOP, [{ id: dish, set: { storageId: "frozen" } }]);
  expect(await seen()).toEqual([]);
});
