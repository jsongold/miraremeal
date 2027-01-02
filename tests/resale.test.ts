import { afterAll, beforeAll, expect, it } from "vitest";
import type * as Handover from "@/lib/handover";
import type * as Inbox from "@/lib/inbox";
import type * as Refunds from "@/lib/refunds";
import type * as Resale from "@/lib/resale";
import type * as Sales from "@/lib/sales";
import { SHOP, setUp } from "./order-helpers";

let t: Awaited<ReturnType<typeof setUp>>, resale: typeof Resale, h: typeof Handover, sales: typeof Sales, refunds: typeof Refunds, inbox: typeof Inbox;
beforeAll(async () => {
  t = await setUp();
  [resale, h, sales, refunds, inbox] = await Promise.all(
    [import("@/lib/resale"), import("@/lib/handover"), import("@/lib/sales"), import("@/lib/refunds"), import("@/lib/inbox")]);
});
afterAll(async () => { await t?.sql.end(); });

/** A dish that its buyer offers to others */
async function offered(method = "pickup") {
  const offer = (await t.findLunch(method))[0]!;
  const order = await t.addOrder([offer], method === "delivery" ? 300 : 0);
  const rightId = order.rightIds[0]!;
  expect(await resale.offerRight(order.userId, rightId)).toBeNull();
  const [listing] = await t.sql<{ id: string }[]>`select id from listings where right_id = ${rightId} and status = 'open'`;
  return { ...order, offer, rightId, listingId: listing!.id };
}
const rights = (rightId: string) => t.sql<{ id: string; userId: string; status: string }[]>`
  select id, user_id, status from rights where id = ${rightId} or origin_id = ${rightId} order by created_at`;
const at = (date: string) => new Date(`${date}T11:30:00+09:00`);

it("moves a dish to the next person only when they have paid, with a new code", async () => {
  const a = await offered();
  const b = await t.addBuyer();
  const old = (await h.getPickup(a.userId, a.rightId, "ja"))!;
  const failed = await t.place.buyListing(b, a.listingId, a.total, "failure");
  if ("error" in failed) throw new Error(failed.error);
  expect(await rights(a.rightId)).toEqual([{ id: a.rightId, userId: a.userId, status: "on_sale" }]);

  const waiting = await t.place.buyListing(b, a.listingId, a.total, "pending");
  if ("error" in waiting) throw new Error(waiting.error);
  // An app that lost the answer asks again, and gets the same order
  expect(await t.place.buyListing(b, a.listingId, a.total)).toEqual(waiting);
  // While someone pays, nobody else can buy it, and it cannot be taken back
  expect(await t.place.buyListing(await t.addBuyer(), a.listingId, a.total)).toEqual({ error: "soldOut" });
  expect(await resale.withdraw(a.userId, a.rightId)).toBe("busy");
  expect((await rights(a.rightId)).map((r) => r.status)).toEqual(["on_sale", "pending"]);

  await t.place.settle({ reference: `order_${waiting.orderId}`, status: "succeeded" });
  const [sold, next] = await rights(a.rightId);
  expect([sold!.status, next!.status, next!.userId]).toEqual(["sold", "valid", b]);
  const fresh = (await h.getPickup(b, next!.id, "ja"))!;
  expect(fresh.token).not.toBe(old.token);
  const url = (token: string) => `https://example.com${h.qrPath(token)}`;
  expect(await h.findRight(SHOP, url(old.token), at(a.offer.date))).toMatchObject({ refusal: "sold" });
  expect(await h.findRight(SHOP, url(fresh.token), at(a.offer.date))).toMatchObject({ refusal: null });

  const fee = Math.floor(a.total * 0.1);
  expect(await t.ledgerOf(waiting.orderId)).toEqual([
    { kind: "resale", account: "service", amount: a.total }, { kind: "resale", account: "credit", amount: fee - a.total },
    { kind: "resale", account: "platform", amount: -fee },
  ]);
  expect(await resale.getCredit(a.userId)).toBe(a.total - fee);
  expect((await inbox.listNotices(a.userId)).map((n) => n.kind)).toEqual(["sold"]);

  // The shop cannot make it after all: the person who has it now gets the money, and the first one keeps the credit
  await refunds.cancelOffer(SHOP, a.offer.id, "x");
  const all = [...await t.ledgerOf(a.orderId), ...await t.ledgerOf(waiting.orderId)];
  const sum = (account: string) => all.filter((l) => l.account === account).reduce((total, l) => total + l.amount, 0);
  expect([sum("service"), sum("shop"), sum("credit"), sum("platform")]).toEqual([a.total, 0, fee - a.total, -fee]);
});

it("sells to one person when two pay at once", async () => {
  const { listingId, total, rightId } = await offered();
  const buyers = [await t.addBuyer(), await t.addBuyer()];
  const results = await Promise.all(buyers.map((b) => t.place.buyListing(b, listingId, total)));
  expect(results.filter((r) => "orderId" in r)).toHaveLength(1);
  expect((await rights(rightId)).map((r) => r.status)).toEqual(["sold", "valid"]);
});

it("does not use up stock, and hides dishes from those who cannot eat them", async () => {
  const { offer, userId, listingId } = await offered();
  const [row] = await t.sql<{ remaining: number }[]>`select remaining from offer_details where id = ${offer.id}`;
  const buyer = await t.addBuyer();
  await t.place.buyListing(buyer, listingId, offer.price, "pending");
  expect(await t.sql`select remaining from offer_details where id = ${offer.id}`).toEqual([row]);
  const other = await offered();
  const [{ allergens }] = await t.sql<[{ allergens: string[] }]>`select allergens from menus where id = ${other.offer.menuId}`;
  const ids = async (who: string, excludedAllergens: string[], areaId = "sample") => (await resale.listListings(who, { excludedAllergens, areaId }, "ja")).map((l) => l.id);
  expect(await ids(buyer, [])).toContain(other.listingId);
  expect(await ids(buyer, [allergens[0]!])).not.toContain(other.listingId);
  expect(await ids(other.userId, [])).not.toContain(other.listingId);
  expect(await ids(buyer, [], "elsewhere")).toEqual([]);
  expect(userId).not.toBe(other.userId);
});

it("gives a dish back when it is withdrawn or nobody bought it", async () => {
  const a = await offered();
  expect(await resale.withdraw(await t.addBuyer(), a.rightId)).toBe("gone");
  expect(await resale.withdraw(a.userId, a.rightId)).toBeNull();
  expect(await resale.offerRight(a.userId, a.rightId)).toBeNull();
  await resale.closeListings(at(a.offer.date));
  expect((await rights(a.rightId))[0]!.status).toBe("valid");
  expect((await inbox.listNotices(a.userId)).map((n) => n.kind)).toEqual(["unsold"]);
});

it("follows the terms of the shop, and is off without the setting", async () => {
  const offer = (await t.findLunch())[0]!;
  const { userId, rightIds: [rightId] } = await t.addOrder([offer]);
  expect(await resale.offerRight(userId, rightId!, new Date(`${offer.date}T09:00:00+09:00`))).toBe("closed");
  await sales.saveResaleTerms(SHOP.providerId, { resaleAllowed: false, resaleCloseHours: 2 });
  expect(await resale.offerRight(userId, rightId!)).toBe("off");
  await sales.saveResaleTerms(SHOP.providerId, { resaleAllowed: true, resaleCloseHours: 2 });
  await t.sql`insert into settings (key, value) values ('resale', '{"enabled": false}')`;
  expect(await resale.offerRight(userId, rightId!)).toBe("off");
  await t.sql`insert into settings (key, value) values ('resale', '{"enabled": true}')`;
});

it("adds up what a shop earned, and sends each yen once after the day is over", async () => {
  const month = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
  const total = (await sales.listSales(SHOP.providerId, month)).reduce((sum, s) => sum + s.amount, 0);
  const [ledger] = await t.sql<{ sum: number }[]>`select -sum(amount)::integer as sum from ledger where account = 'shop' and provider_id = ${SHOP.providerId}`;
  expect(total).toBe(ledger!.sum);
  expect(await sales.payOut(SHOP.providerId)).toBe(0);
  await t.sql`update offers set pickup_start = pickup_start - interval '60 days' where id in (select offer_id from rights)`;
  const sent = await Promise.all([sales.payOut(SHOP.providerId), sales.payOut(SHOP.providerId)]);
  expect(sent.toSorted((x, y) => x - y)).toEqual([0, total]);
  expect(await sales.listPayouts(SHOP.providerId)).toMatchObject([{ amount: total }]);
});

it("expires dishes nobody came for, once a day", async () => {
  const offer = (await t.findLunch())[0]!;
  const { rightIds: [rightId] } = await t.addOrder([offer]);
  const { runDaily } = await import("@/lib/daily");
  await runDaily();
  expect((await rights(rightId!))[0]!.status).toBe("valid");
  await runDaily(new Date(`${offer.date}T23:59:00+09:00`));
  expect((await rights(rightId!))[0]!.status).toBe("expired");
});
