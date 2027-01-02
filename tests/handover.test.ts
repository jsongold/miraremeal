import { afterAll, beforeAll, expect, it } from "vitest";
import type * as Handover from "@/lib/handover";
import type * as Inbox from "@/lib/inbox";
import type * as ShopOrders from "@/lib/shop-orders";
import { ADDRESS, OTHER_SHOP, SHOP, setUp } from "./order-helpers";

let t: Awaited<ReturnType<typeof setUp>>, h: typeof Handover, orders: typeof ShopOrders, inbox: typeof Inbox;
beforeAll(async () => {
  t = await setUp();
  [h, orders, inbox] = await Promise.all([import("@/lib/handover"), import("@/lib/shop-orders"), import("@/lib/inbox")]);
});
afterAll(async () => { await t?.sql.end(); });

/** An order, and a time on the day it is picked up (lunch is from 11:00 to 14:00, and use-by is 16:00) */
async function pickup(offset = 0) {
  const offer = (await t.findLunch())[offset]!;
  const order = await t.addOrder([offer]);
  const code = (await h.getPickup(order.userId, order.rightIds[0]!, "ja"))!;
  return { ...order, rightId: order.rightIds[0]!, code, at: (time: string) => new Date(`${offer.date}T${time}:00+09:00`) };
}
const url = (token: string) => `https://example.com${h.qrPath(token)}`;
const events = (rightId: string) => t.sql`select from_status, to_status, changed_by from right_events where right_id = ${rightId}`;

it("gives a code only to its owner, and only what is needed to those with the link", async () => {
  const { code, userId, rightId, total } = await pickup();
  expect(code).toMatchObject({ number: expect.stringMatching(/^\d{4}$/), token: expect.stringMatching(/^[\w-]{32}$/), status: "valid" });
  expect(await h.getPickup(await t.addBuyer(), rightId, "ja")).toBeNull();
  const shared = JSON.stringify(await h.getShared(code.token, "ja"));
  expect(shared).toContain(code.name);
  for (const hidden of [String(total), userId, ADDRESS.name, "price"]) expect(shared).not.toContain(hidden);
  expect(await h.getShared("x".repeat(32), "ja")).toBeNull();
});

it("reads links and numbers, also full-width ones", () => {
  const token = "a".repeat(32);
  expect([url(token), " ０１２３ ", "12345", "https://example.com/r/short", ""].map(h.readCode))
    .toEqual([{ token }, { number: "0123" }, null, null, null]);
});

it("finds a dish by link or number, but not for another shop or a number on another day", async () => {
  const { code, at, rightId, userId } = await pickup();
  const found = await h.findRight(SHOP, url(code.token), at("11:30"));
  expect(found).toMatchObject({ rightId, refusal: null, late: false, orderNumber: expect.any(String) });
  expect(JSON.stringify(found)).not.toContain(userId);
  expect(await h.findRight(SHOP, code.number, at("11:30"))).toMatchObject({ rightId });
  expect(await h.findRight(OTHER_SHOP, url(code.token), at("11:30"))).toBeNull();
  expect(await h.receive(OTHER_SHOP, rightId, at("11:30"))).toBe("gone");
  const before = new Date(at("11:30").getTime() - 24 * 3600_000);
  expect(await h.findRight(SHOP, code.number, before)).toBeNull();
  expect(await h.findRight(SHOP, url(code.token), before)).toMatchObject({ refusal: "wrongDay" });
});

it("can be given late on the day until the use-by time, and only once from two devices", async () => {
  const { code, at, rightId } = await pickup();
  expect(await h.findRight(SHOP, url(code.token), at("15:30"))).toMatchObject({ refusal: null, late: true });
  expect(await h.receive(SHOP, rightId, at("16:00"))).toBe("pastUseBy");
  const both = await Promise.all([h.receive(SHOP, rightId, at("15:30")), h.receive(SHOP, rightId, at("15:30"))]);
  expect(both.toSorted()).toEqual([null, "received"].toSorted());
  expect(await events(rightId)).toMatchObject([{ fromStatus: "valid", toStatus: "received", changedBy: SHOP.userId }]);
  expect(await h.findRight(SHOP, url(code.token), at("15:40"))).toMatchObject({ refusal: "received", receivedAt: expect.any(Date) });
});

it("refuses every other state", () => {
  const item = { method: "pickup" as const, pickupStart: "2027-01-08T02:00:00Z", consumeBy: "2027-01-08T07:00:00Z" };
  const now = new Date("2027-01-08T03:00:00Z");
  expect((["valid", "on_sale", "sold", "refunded", "expired", "received"] as const).map((status) => h.refusalOf({ status, item }, now)))
    .toEqual([null, "onSale", "sold", "refunded", "expired", "received"]);
  expect(h.refusalOf({ status: "valid", item: { ...item, method: "delivery" } }, now)).toBe("delivery");
});

it("sends and delivers in order, and keeps a record", async () => {
  const [offer] = await t.findLunch("delivery");
  const { rightIds, userId } = await t.addOrder([offer!], 300);
  expect(await h.getPickup(userId, rightIds[0]!, "ja")).toBeNull();
  expect(await h.moveDelivery(SHOP, rightIds, "received")).toBe(0);
  expect(await h.moveDelivery(OTHER_SHOP, rightIds, "shipped")).toBe(0);
  expect(await h.moveDelivery(SHOP, rightIds, "shipped")).toBe(1);
  expect(await h.moveDelivery(SHOP, rightIds, "received")).toBe(1);
  expect(await h.moveDelivery(SHOP, rightIds, "received")).toBe(0);
  expect((await events(rightIds[0]!)).map((e) => e.toStatus)).toEqual(["shipped", "received"]);
});

it("shows the shop its own orders without who bought them, and counts the new ones", async () => {
  await orders.seeOrders(SHOP.userId);
  const [offer] = await t.findLunch("delivery");
  const { userId, rightIds } = await t.addOrder([offer!], 300);
  expect((await orders.listShopOrders(SHOP.providerId, offer!.date)).find((o) => o.rightId === rightIds[0])).toMatchObject({ address: null });
  const list = await orders.listShopOrders(SHOP.providerId, offer!.date, new Date(`${offer!.date}T09:00:00+09:00`));
  const own = list.find((o) => o.rightId === rightIds[0])!;
  expect(own).toMatchObject({ status: "valid", method: "delivery", address: { postalCode: ADDRESS.postalCode, address: ADDRESS.address } });
  for (const hidden of [ADDRESS.name, ADDRESS.phone, userId]) expect(JSON.stringify(list)).not.toContain(hidden);
  expect((await orders.listShopOrders(OTHER_SHOP.providerId, offer!.date)).some((o) => o.rightId === rightIds[0])).toBe(false);
  expect(await orders.countNewOrders(SHOP.userId)).toBe(1);
  await orders.seeOrders(SHOP.userId);
  expect(await orders.countNewOrders(SHOP.userId)).toBe(0);
});

it("reminds of a pickup the day before and on the day", async () => {
  const { userId, at, rightId } = await pickup();
  const day = (n: number) => new Date(at("09:00").getTime() + n * 24 * 3600_000);
  expect((await inbox.listNotices(userId, day(-2))).length).toBe(0);
  expect(await inbox.listNotices(userId, day(-1))).toMatchObject([{ key: `pickup:${rightId}`, kind: "pickup" }]);
  expect((await inbox.listNotices(userId, day(0))).length).toBe(1);
  expect((await inbox.listNotices(userId, day(1))).length).toBe(0);
});
