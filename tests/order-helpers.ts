import { existsSync } from "node:fs";
import { mondayOf } from "@/lib/dates";
import { resetDatabase } from "../scripts/reset";

export const SHOP = { userId: "40000000-0000-4000-8000-000000000001", providerId: "10000000-0000-4000-8000-000000000001" };
export const OTHER_SHOP = { ...SHOP, providerId: "10000000-0000-4000-8000-000000000002" };
export const ADDRESS = { name: "見本 太郎", postalCode: "1000001", address: "東京都見本区1-2-3", building: "", phone: "0312345678" };
export type TestOffer = { id: string; menuId: string; date: string; price: number; remaining: number };

/** Resets the test database and loads what the tests of orders use */
export async function setUp() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  Object.assign(process.env, { DATABASE_URL: url, AUTH_SECRET: "test" });
  const [{ db }, prefs, addresses, place, { insertProposal }, { getOffers }] = await Promise.all([
    import("@/lib/db"), import("@/lib/preferences"), import("@/lib/addresses"), import("@/lib/place-order"),
    import("@/lib/proposals"), import("@/lib/offers"),
  ]);
  const sql = db();

  /** Fresh dishes of the first shop for lunch that can still be ordered */
  const findLunch = (method = "pickup") => sql<TestOffer[]>`
    select id, menu_id, pickup_date::text as date, price, remaining from offer_details where method = ${method} and level = 4 and meal_time = 'lunch'
      and order_deadline > now() and provider_id = ${SHOP.providerId} order by pickup_date, menu_id`;

  async function addBuyer(): Promise<string> {
    const [user] = await sql<{ id: string }[]>`insert into profiles (email) values (${`${crypto.randomUUID()}@example.com`}) returning id`;
    await prefs.savePreferences(user!.id, {
      areaId: "sample", days: [0, 1, 2, 3, 4], mealBudget: 2000, maxEffort: "cook", priorities: [], excludedAllergens: [],
      nutritionGoal: "balance", receive: [], suggestionsEnabled: false,
    });
    await prefs.saveTaps(user!.id, { swapped: [], allergensAnswered: true });
    await addresses.saveAddress(user!.id, ADDRESS);
    return user!.id;
  }

  /** A plan of these offers, as the buyer sees it before paying */
  async function addPlan(userId: string, offers: TestOffer[], shipping = 0) {
    const dishes = await getOffers(offers.map((o) => o.id), "ja");
    const meals = [...Map.groupBy(offers, (o) => o.date)].map(([date, of]) => ({
      date, dishes: of.map((o) => dishes.find((d) => d.id === o.id)!), price: 0, score: 0, reason: null,
    }));
    const proposalId = await sql.begin((tx) => insertProposal(tx, userId, new Date(), {
      groupId: crypto.randomUUID(), version: 1, source: "panel", weekStart: mondayOf(offers[0]!.date), savedAt: null, shipping, meals,
      conditions: { mode: "plan", days: [0], budget: 2000, kinds: [], goal: "balance", maxEffort: "cook", priorities: [], draft: true },
    }));
    return { userId, proposalId: proposalId!, total: offers.reduce((sum, o) => sum + o.price, shipping) };
  }

  /** A paid order, and its rights */
  async function addOrder(offers: TestOffer[], shipping = 0) {
    const plan = await addPlan(await addBuyer(), offers, shipping);
    const placed = await place.placeOrder(plan.userId, plan.proposalId, plan.total);
    if ("error" in placed) throw new Error(placed.error);
    const rights = await sql<{ id: string }[]>`select id from rights where order_id = ${placed.orderId} order by created_at, id`;
    return { ...plan, orderId: placed.orderId, rightIds: rights.map((r) => r.id) };
  }
  const ledgerOf = (orderId: string) => sql<{ kind: string; account: string; amount: number }[]>`
    select kind, account, amount from ledger where order_id = ${orderId} order by id`;
  return { sql, place, findLunch, addBuyer, addPlan, addOrder, ledgerOf };
}
