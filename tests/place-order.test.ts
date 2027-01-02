import { afterAll, beforeAll, expect, it } from "vitest";
import { mockGateway } from "@/lib/payments/mock";
import { SHOP, setUp } from "./order-helpers";

let t: Awaited<ReturnType<typeof setUp>>;
beforeAll(async () => { t = await setUp(); });
afterAll(async () => { await t?.sql.end(); });

const remaining = async (id: string) => (await t.sql<{ remaining: number }[]>`select remaining from offer_details where id = ${id}`)[0]?.remaining;
const rightsOf = (userId: string) => t.sql<{ status: string; item: Record<string, unknown> }[]>`select status, item from rights where user_id = ${userId}`;
const reference = (orderId: string) => `order_${orderId}`;

it("confirms a paid order, takes the stock and splits the money", async () => {
  const [offer] = await t.findLunch();
  const before = (await remaining(offer!.id))!;
  const { orderId, userId, total, proposalId } = await t.addOrder([offer!]);
  expect(await t.place.getOrder(userId, orderId)).toMatchObject({ status: "paid", total, number: expect.stringMatching(/^[A-Z2-9]{6}$/) });
  expect(await remaining(offer!.id)).toBe(before - 1);
  const fee = Math.floor(total * 0.1);
  expect(await t.ledgerOf(orderId)).toEqual([
    { kind: "payment", account: "service", amount: total }, { kind: "payment", account: "shop", amount: fee - total },
    { kind: "payment", account: "platform", amount: -fee },
  ]);
  // Pressing again, or hearing the same again, changes nothing
  expect(await t.place.placeOrder(userId, proposalId, total)).toEqual({ orderId });
  await t.place.settle({ reference: reference(orderId), status: "succeeded" });
  await t.place.settle({ reference: reference(orderId), status: "failed" });
  expect(await t.ledgerOf(orderId)).toHaveLength(3);
  expect((await rightsOf(userId)).map((r) => r.status)).toEqual(["valid"]);
  // Nobody else can open it
  expect(await t.place.getOrder(await t.addBuyer(), orderId)).toBeNull();
});

it("keeps what was ordered when the shop changes the dish", async () => {
  const [offer] = await t.findLunch();
  const { userId } = await t.addOrder([offer!]);
  await t.sql`update menus set price = price + 100, name = '変えた名前' where id = ${offer!.menuId}`;
  const [right] = await rightsOf(userId);
  expect(right!.item).toMatchObject({ price: offer!.price, providerId: SHOP.providerId });
  expect(right!.item.name).not.toBe("変えた名前");
  await t.sql`update menus set price = ${offer!.price} where id = ${offer!.menuId}`;
});

it("does not order when the payment fails, and can be paid again", async () => {
  const [offer] = await t.findLunch();
  const before = await remaining(offer!.id);
  const { userId, proposalId, total } = await t.addPlan(await t.addBuyer(), [offer!]);
  const failed = await t.place.placeOrder(userId, proposalId, total, "failure");
  if ("error" in failed) throw new Error(failed.error);
  expect(await t.place.getOrder(userId, failed.orderId)).toMatchObject({ status: "failed", canRetry: true });
  expect([await remaining(offer!.id), await rightsOf(userId), await t.ledgerOf(failed.orderId)]).toEqual([before, [], []]);
  const again = await t.place.placeOrder(userId, proposalId, total);
  expect(again).not.toEqual(failed);
  expect(await rightsOf(userId)).toHaveLength(1);
});

it("holds the stock of a payment being checked until the answer comes", async () => {
  const [offer] = await t.findLunch();
  const before = (await remaining(offer!.id))!;
  const { userId, proposalId, total } = await t.addPlan(await t.addBuyer(), [offer!]);
  const placed = await t.place.placeOrder(userId, proposalId, total, "pending");
  if ("error" in placed) throw new Error(placed.error);
  expect(await remaining(offer!.id)).toBe(before - 1);
  expect(await t.place.getOrder(userId, placed.orderId)).toMatchObject({ status: "pending" });
  await t.place.settle(mockGateway.readNotice({ reference: reference(placed.orderId), outcome: "success" })!);
  expect(await t.place.getOrder(userId, placed.orderId)).toMatchObject({ status: "paid" });
  expect(mockGateway.readNotice({ outcome: "success" })).toBeNull();
});

it("never sells more than there is, when many pay at once or an answer comes late", async () => {
  const offer = (await t.findLunch()).at(-1)!;
  const taken = await t.sql`select from taken_rights where offer_id = ${offer.id}`;
  await t.sql`update menus set daily_count = ${taken.length + 2} where id = ${offer.menuId}`;
  const plans = [];
  for (let i = 0; i < 5; i++) plans.push(await t.addPlan(await t.addBuyer(), [offer]));
  const results = await Promise.all(plans.map((p) => t.place.placeOrder(p.userId, p.proposalId, p.total)));
  expect(results.filter((r) => "orderId" in r)).toHaveLength(2);
  expect(results.filter((r) => "error" in r && r.error === "soldOut")).toHaveLength(3);

  await t.sql`update menus set daily_count = daily_count + 1 where id = ${offer.menuId}`;
  const late = await t.addPlan(await t.addBuyer(), [offer]);
  const placed = await t.place.placeOrder(late.userId, late.proposalId, late.total, "pending");
  if ("error" in placed) throw new Error(placed.error);
  await t.sql`update rights set held_until = now() - interval '1 minute' where order_id = ${placed.orderId}`;
  await t.addOrder([offer]);
  await t.place.settle({ reference: reference(placed.orderId), status: "succeeded" });
  expect(await t.place.getOrder(late.userId, placed.orderId)).toMatchObject({ status: "failed" });
  const lines = await t.ledgerOf(placed.orderId);
  expect([lines.length, lines.reduce((sum, l) => sum + (l.account === "service" ? l.amount : 0), 0)]).toEqual([4, 0]);
  await t.sql`update menus set daily_count = null where id = ${offer.menuId}`;
});

it("stops when the price is not the one agreed to", async () => {
  const [offer] = await t.findLunch();
  const { userId, proposalId, total } = await t.addPlan(await t.addBuyer(), [offer!]);
  expect(await t.place.placeOrder(userId, proposalId, total - 1)).toEqual({ error: "changed" });
  expect(await t.place.placeOrder(await t.addBuyer(), proposalId, total)).toEqual({ error: "changed" });
});

it("gives the delivery fee to the shop, and keeps the address", async () => {
  const [offer] = await t.findLunch("delivery");
  const { orderId, total } = await t.addOrder([offer!], 300);
  const lines = await t.ledgerOf(orderId);
  expect(lines.filter((l) => l.account === "shop").map((l) => -l.amount)).toEqual([offer!.price - Math.floor(offer!.price * 0.1), 300]);
  expect(lines[0]!.amount).toBe(total);
  expect((await t.sql`select address ->> 'postalCode' as code from orders where id = ${orderId}`)[0]!.code).toBe("1000001");
});

it("refuses money that does not add up, and changes to the ledger", async () => {
  await expect(t.sql`insert into ledger (entry_id, kind, account, amount) values (gen_random_uuid(), 'adjustment', 'platform', 5)`).rejects.toThrow("add up");
  await expect(t.sql`update ledger set amount = 0`).rejects.toThrow();
});
