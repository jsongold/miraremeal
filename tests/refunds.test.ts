import { afterAll, beforeAll, expect, it } from "vitest";
import type * as Dishes from "@/lib/dishes";
import { isAgentStopped } from "@/lib/settings";
import type * as Inbox from "@/lib/inbox";
import type * as Operator from "@/lib/operator";
import type * as Refunds from "@/lib/refunds";
import { OTHER_SHOP, SHOP, setUp, type TestOffer } from "./order-helpers";

const [OP1, OP2] = ["50000000-0000-4000-8000-000000000001", "50000000-0000-4000-8000-000000000002"];
let t: Awaited<ReturnType<typeof setUp>>, refunds: typeof Refunds, operator: typeof Operator, dishes: typeof Dishes, inbox: typeof Inbox;
beforeAll(async () => {
  t = await setUp();
  [refunds, operator, dishes, inbox] = await Promise.all([import("@/lib/refunds"), import("@/lib/operator"), import("@/lib/dishes"), import("@/lib/inbox")]);
});
afterAll(async () => { await t?.sql.end(); });

/** What each account has left of an order. Every refund in full ends at 0 */
async function left(orderId: string) {
  const sums: Record<string, number> = {};
  for (const { account, amount } of await t.ledgerOf(orderId)) sums[account] = (sums[account] ?? 0) + amount;
  return sums;
}
const statuses = (orderId: string) => t.sql<{ status: string }[]>`select status from rights where order_id = ${orderId} order by created_at, id`
  .then((rows) => rows.map((r) => r.status));
const offered = async (id: string) => (await t.sql`select from offer_details where id = ${id}`).length === 1;

it("shows what a dish that cannot be made affects, and refunds everyone once", async () => {
  const [offer] = await t.findLunch();
  const [a, b] = [await t.addOrder([offer!]), await t.addOrder([offer!])];
  expect(await refunds.listAffected(SHOP, offer!.menuId)).toMatchObject([{ offerId: offer!.id, count: 2, numbers: [expect.any(String), expect.any(String)] }]);
  expect(await refunds.cancelOffer(OTHER_SHOP, offer!.id, "x")).toBeNull();
  expect(await refunds.cancelOffer(SHOP, offer!.id, "材料が足りない")).toBe(2);
  expect(await refunds.cancelOffer(SHOP, offer!.id, "材料が足りない")).toBe(0);
  for (const { orderId, userId } of [a, b]) {
    expect(await left(orderId)).toEqual({ service: 0, shop: 0, platform: 0 });
    expect(await statuses(orderId)).toEqual(["refunded"]);
    expect((await inbox.listNotices(userId)).map((n) => n.kind)).toEqual(["refunded"]);
  }
  expect([await offered(offer!.id), (await refunds.listAffected(SHOP, offer!.menuId)).length]).toEqual([false, 0]);
});

it("gives the delivery fee back with the last dish of the delivery", async () => {
  const offers = await t.findLunch("delivery");
  const [one, two] = offers.filter((o) => o.date === offers[0]!.date) as [TestOffer, TestOffer];
  const { orderId, total } = await t.addOrder([one, two], 300);
  await refunds.cancelOffer(SHOP, one.id, "x");
  expect((await left(orderId)).service).toBe(total - one.price);
  await refunds.cancelOffer(SHOP, two.id, "x");
  expect(await left(orderId)).toEqual({ service: 0, shop: 0, platform: 0 });
});

it("does not confirm a payment that succeeds after the shop stopped", async () => {
  const offer = (await t.findLunch())[0]!;
  const { userId, proposalId, total } = await t.addPlan(await t.addBuyer(), [offer]);
  const placed = await t.place.placeOrder(userId, proposalId, total, "pending");
  if ("error" in placed) throw new Error(placed.error);
  await refunds.cancelOffer(SHOP, offer.id, "x");
  await t.place.settle({ reference: `order_${placed.orderId}`, status: "succeeded" });
  expect(await t.place.getOrder(userId, placed.orderId)).toMatchObject({ status: "failed" });
  expect(await left(placed.orderId)).toEqual({ service: 0, platform: 0 });
});

it("needs a second person to move money by hand", async () => {
  const offer = (await t.findLunch())[0]!;
  const { orderId, rightIds } = await t.addOrder([offer]);
  const [order] = await t.sql<{ number: string }[]>`select number from orders where id = ${orderId}`;
  expect(await operator.findOrder(order!.number)).toMatchObject([{ rightId: rightIds[0], status: "valid" }]);
  expect([await operator.recordReceived(OP1!, order!.number, "cash"), await operator.recordReceived(OP2!, order!.number, "transfer")]).toEqual([true, false]);
  expect(await operator.getReceived(order!.number)).toMatchObject({ method: "cash" });
  expect(await operator.askRefund(OP1!, rightIds[0]!, "傷んでいた")).toBe(true);
  expect(await operator.askRefund(OP2!, rightIds[0]!, "二重")).toBe(false);
  const [asked] = await operator.listAdjustments(OP1!);
  expect(asked).toMatchObject({ kind: "refund", isOwn: true, amount: offer.price });
  expect(await operator.decide(OP1!, asked!.id, true)).toBe("own");
  expect(await statuses(orderId)).toEqual(["valid"]);
  expect(await operator.decide(OP2!, asked!.id, true)).toBe("done");
  expect(await operator.decide(OP2!, asked!.id, true)).toBe("gone");
  expect([await statuses(orderId), await left(orderId)]).toEqual([["refunded"], { service: 0, shop: 0, platform: 0 }]);

  await operator.askShopAmount(OP1!, SHOP.providerId, -500, "送りすぎ");
  const [amount] = await operator.listAdjustments(OP2!);
  expect(await operator.decide(OP2!, amount!.id, true)).toBe("done");
  expect(await t.sql`select account, amount from ledger where kind = 'adjustment' order by id`).toEqual([{ account: "shop", amount: 500 }, { account: "platform", amount: -500 }]);
});

it("stops an area, a shop or a dish at once until it is lifted", async () => {
  const offer = (await t.findLunch())[0]!;
  for (const [scope, target] of [["area", "sample"], ["provider", SHOP.providerId], ["menu", offer.menuId]] as const) {
    expect(await operator.addStop(OP1!, scope, target, "確認中")).toBe(true);
    expect(await offered(offer.id)).toBe(false);
    const [stop] = await operator.listStops();
    expect(stop).toMatchObject({ scope, target, name: expect.any(String) });
    await operator.liftStop(OP2!, stop!.id);
    expect(await offered(offer.id)).toBe(true);
  }
  expect(await operator.addStop(OP1!, "menu", "nothing", "x")).toBe(false);
  await operator.addStop(OP1!, "agent", "all", "x");
  expect(await isAgentStopped()).toBe(true);
  // The record stays
  expect(await t.sql`select from stops`).toHaveLength(4);
});

it("tells those who ordered a dish when its allergens change", async () => {
  const offer = (await t.findLunch())[0]!;
  const { userId } = await t.addOrder([offer]);
  await t.sql`update menus set allergens_confirmed_at = now(), allergens = '{egg}', grams = 400, daily_count = 50 where id = ${offer.menuId}`;
  expect(await dishes.changeDishes(SHOP, [{ id: offer.menuId, set: { allergens: ["egg", "shrimp"], allergensConfirmed: true } }])).toHaveProperty("batchId");
  expect(await inbox.listNotices(userId)).toMatchObject([{ kind: "changed", data: { before: "卵", after: expect.stringContaining("えび") } }]);
});
