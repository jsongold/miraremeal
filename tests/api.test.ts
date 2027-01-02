import { createHmac } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { handle as Handle } from "@/api/handle";
import { type Key, type Options, toRequest } from "@/api/call";
import { ADDRESS, OTHER_SHOP, SHOP, setUp } from "./order-helpers";

let t: Awaited<ReturnType<typeof setUp>>, handle: typeof Handle;
beforeAll(async () => { t = await setUp(); ({ handle } = await import("@/api/handle")); });
afterAll(async () => { await t?.sql.end(); });

const signed = (userId: string, kind: string, expires = Math.floor(Date.now() / 1000) + 60) =>
  `${userId}.${expires}.${createHmac("sha256", "test").update(`${kind}:${userId}:${expires}`).digest("hex")}`;
const member = (userId: string) => `session=${signed(userId, "member")}`;
const shop = (userId = SHOP.userId) => `${member(userId)}; shop=${signed(userId, "shop")}`;

async function ask(key: Key, cookie = "", options: Options = {}, headers: Record<string, string> = {}) {
  const { url, init } = toRequest(key, options);
  const response = await handle(new Request(`http://app.test${url}`, { ...init, headers: { host: "app.test", cookie, ...headers } }));
  return { status: response.status, body: await response.json() };
}
const refused = (status: number, code: string) => ({ status, body: { error: { code } } });

it("orders once, even if it is sent again, and shows the order only to its buyer", async () => {
  const plan = await t.addPlan(await t.addBuyer(), [(await t.findLunch())[0]!]);
  const body = { planId: plan.proposalId, total: plan.total };
  expect(await ask("POST /orders", member(plan.userId), { body: { ...body, total: plan.total - 1 } })).toEqual(refused(409, "changed"));
  const first = await ask("POST /orders", member(plan.userId), { body });
  expect(first.status).toBe(200);
  expect(await ask("POST /orders", member(plan.userId), { body })).toEqual(first);
  expect((await t.sql`select count(*)::integer as n from payments where order_id = ${first.body.orderId}`)[0]!.n).toBe(1);

  const params = { id: first.body.orderId };
  const own = await ask("GET /orders/:id", member(plan.userId), { params });
  expect(own.body).toMatchObject({ status: "paid", total: plan.total });
  expect(own.body).not.toHaveProperty("reference");
  expect(await ask("GET /orders/:id", member(await t.addBuyer()), { params })).toEqual(refused(404, "notFound"));
});

it("lets nobody in with a missing, old or forged login, or from another site", async () => {
  const userId = await t.addBuyer();
  const order = (cookie: string, headers = {}) => ask("POST /orders", cookie, { body: { planId: "x", total: 1 } }, headers);
  const old = `session=${signed(userId, "member", Math.floor(Date.now() / 1000) - 1)}`;
  const guestMade = `session=${signed(userId, "guest")}`;
  for (const cookie of ["", old, guestMade, `session=${userId}.9999999999.00`]) expect(await order(cookie)).toEqual(refused(401, "login"));
  for (const origin of ["https://evil.test", "null"]) expect(await order(member(userId), { origin })).toEqual(refused(403, "origin"));
  // The same request from our own site gets as far as the check of its values
  expect(await order(member(userId), { origin: "http://app.test" })).toEqual(refused(400, "invalid"));
});

it("opens the shop only after the second step, and only for its own dishes", async () => {
  const buyer = await t.addBuyer();
  expect(await ask("GET /shop/orders", member(buyer))).toEqual(refused(403, "notShop"));
  expect(await ask("GET /shop/orders", member(SHOP.userId))).toEqual(refused(403, "secondStep"));
  // A second step of someone else does not count
  expect(await ask("GET /shop/orders", `${member(SHOP.userId)}; shop=${signed(buyer, "shop")}`)).toEqual(refused(403, "secondStep"));

  const { rightIds, userId } = await t.addOrder([(await t.findLunch())[1]!]);
  const pickup = await ask("GET /rights/:id/pickup", member(userId), { params: { id: rightIds[0]! } });
  const body = { code: `https://app.test${pickup.body.sharePath}` };
  expect((await ask("POST /shop/pickups/lookup", shop(), { body })).body).toMatchObject({ rightId: rightIds[0] });

  const other = await t.addBuyer();
  await t.sql`insert into provider_members (user_id, provider_id) values (${other}, ${OTHER_SHOP.providerId})`;
  expect((await ask("POST /shop/pickups/lookup", shop(other), { body })).body).toBeNull();
  expect((await ask("POST /shop/rights/:id/receive", shop(other), { params: { id: rightIds[0]! } })).body).toEqual({ refusal: "gone" });
});

it("never tells a shop, or someone with the link, who bought a dish", async () => {
  const delivery = await t.addOrder([(await t.findLunch("delivery"))[0]!], 300);
  const pickup = await t.addOrder([(await t.findLunch())[2]!]);
  const code = await ask("GET /rights/:id/pickup", member(pickup.userId), { params: { id: pickup.rightIds[0]! } });
  const orders = await ask("GET /shop/orders", shop());
  expect(JSON.stringify(orders.body)).toContain(delivery.rightIds[0]);
  const seen = JSON.stringify([orders.body, (await ask("GET /pickups/:token", "", { params: { token: code.body.token } })).body,
    (await ask("POST /shop/pickups/lookup", shop(), { body: { code: code.body.sharePath } })).body]);
  const emails = await t.sql<{ email: string }[]>`select email from profiles where id = any(${[delivery.userId, pickup.userId]}::uuid[])`;
  for (const hidden of [ADDRESS.name, ADDRESS.phone, delivery.userId, pickup.userId, ...emails.map((e) => e.email)]) expect(seen).not.toContain(hidden);
});

it("answers bad requests without doing anything", async () => {
  expect(await ask("GET /orders/:id", member(await t.addBuyer()), { params: { id: "1" } })).toEqual(refused(400, "invalid"));
  expect(await ask("POST /shop/deliveries", shop(), { body: { rightIds: ["1"], to: "shipped" } })).toEqual(refused(400, "invalid"));
  expect(await ask("GET /nothing" as Key)).toEqual(refused(404, "notFound"));
  const broken = await handle(new Request("http://app.test/api/v1/shop/deliveries", { method: "POST", body: "{", headers: { host: "app.test", cookie: shop() } }));
  expect(broken.status).toBe(400);
  expect((await handle(new Request("http://app.test/api/v1/pickups/%E0%A4%A"))).status).toBe(400);
});

it("adds and changes dishes in lists, all or nothing, and only for the shop itself", async () => {
  const added = await ask("POST /shop/dishes", shop(), { body: { dishes: [{ name: "A", price: 500 }, { name: "B" }] } });
  const [a, b] = added.body.ids as [string, string];
  const change = (changes: object[], cookie = shop()) => ask("POST /shop/dishes/changes", cookie, { body: { changes } });
  const priceOf = async (id: string) => (await ask("GET /shop/dishes/:id", shop(), { params: { id } })).body.dish.price;

  expect(await change([{ id: a, set: { price: 600 } }, { id: b, set: { price: -1 } }]))
    .toEqual({ status: 400, body: { error: { code: "wrong", item: 1, fields: ["price"] } } });
  expect((await change([{ id: a, set: { price: 600 } }, { id: b, set: { status: "published" } }])).body.error).toMatchObject({ code: "incomplete" });
  expect((await change([{ id: a, set: { price: 600 }, seen: { price: 1 } }])).body.error.code).toBe("changed");
  expect(await priceOf(a)).toBe(500);

  const other = await t.addBuyer();
  await t.sql`insert into provider_members (user_id, provider_id) values (${other}, ${OTHER_SHOP.providerId})`;
  expect((await change([{ id: a, set: { price: 1 } }], shop(other))).body.error.code).toBe("gone");
  expect((await ask("GET /shop/dishes/:id", shop(other), { params: { id: a } })).status).toBe(404);

  const { body: { batchId } } = await change([{ id: a, set: { price: 600 } }, { id: b, set: { price: 700 } }]);
  expect([await priceOf(a), await priceOf(b)]).toEqual([600, 700]);
  expect((await ask("POST /shop/dishes/undo", shop(), { body: { batchId } })).status).toBe(200);
  expect([await priceOf(a), await priceOf(b)]).toEqual([500, null]);
});

it("takes only small pictures, and closed days that exist", async () => {
  const photo = (bytes: number[]) => ask("POST /shop/photos", shop(), { body: { data: Buffer.from(bytes).toString("base64") } });
  expect((await photo([0xff, 0xd8, 0xff, 0])).body.address).toMatch(/^\/photos\//);
  expect(await photo([0x3c, 0x73, 0x76, 0x67])).toEqual(refused(400, "invalid"));
  expect((await ask("POST /shop/photos", shop(), { body: { data: "A".repeat(1_500_000) } })).status).toBe(400);
  expect((await ask("POST /shop/closures", shop(), { body: { from: "2027-02-30", to: "2027-03-01" } })).body.error.fields).toEqual(["from", "to"]);
  expect((await ask("POST /shop/fees", shop(), { body: { fees: { sample: 300, other: 1 } } })).body.error.fields).toEqual(["other"]);
});

it("opens the operator routes only to operators who passed the second step", async () => {
  const operator = "50000000-0000-4000-8000-000000000001";
  expect(await ask("GET /operator", shop())).toEqual(refused(403, "notOperator"));
  expect(await ask("GET /operator", member(operator))).toEqual(refused(403, "secondStep"));
  expect(await ask("GET /shop/orders", shop(operator))).toEqual(refused(403, "notShop"));
  expect(await ask("GET /second-step", member(await t.addBuyer()))).toEqual(refused(403, "notShop"));

  const { rightIds, userId } = await t.addOrder([(await t.findLunch())[3]!]);
  const [order] = await t.sql<{ number: string }[]>`select number from orders where user_id = ${userId}`;
  const found = await ask("GET /operator", shop(operator), { query: { number: order!.number.toLowerCase() } });
  expect(found.body.order.dishes).toMatchObject([{ rightId: rightIds[0] }]);
  for (const hidden of [ADDRESS.name, ADDRESS.phone, userId]) expect(JSON.stringify(found.body)).not.toContain(hidden);

  const params = { id: rightIds[0]! };
  expect((await ask("POST /operator/rights/:id/refund", shop(), { params, body: { reason: "x" } })).status).toBe(403);
  expect((await ask("POST /operator/rights/:id/refund", shop(operator), { params, body: {} })).status).toBe(400);
  expect((await ask("POST /operator/rights/:id/refund", shop(operator), { params, body: { reason: "x" } })).status).toBe(200);
  const [asked] = (await ask("GET /operator", shop(operator))).body.asked;
  // Nobody approves what they asked for themselves
  expect(await ask("POST /operator/adjustments/:id/approve", shop(operator), { params: { id: asked.id } })).toEqual(refused(409, "own"));
});

it("gives the key of the second step only until it is set up, and locks after wrong codes", async () => {
  // As on a server. Local development also shows the code
  process.env.AUTH_MODE = "";
  const cookie = member(SHOP.userId);
  expect((await ask("GET /second-step", cookie)).body.setup.uri).toMatch(/^otpauth:/);
  await t.sql`update second_factors set confirmed_at = now() where user_id = ${SHOP.userId}`;
  expect((await ask("GET /second-step", cookie)).body).toMatchObject({ setup: null, devCode: null });
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await ask("POST /second-step", cookie, { body: { code: "abc" } })).body.error.code);
  expect(codes).toEqual(["wrong", "wrong", "wrong", "wrong", "locked", "locked"]);
});

it("lets only the holder put a dish up for resale", async () => {
  const { rightIds, userId } = await t.addOrder([(await t.findLunch())[4]!]);
  const offer = (cookie: string) => ask("POST /rights/:id/resale", cookie, { params: { id: rightIds[0]! }, body: { offer: true } });
  const buyer = member(await t.addBuyer());
  expect((await offer(buyer)).body).toEqual({ failure: "gone" });
  expect((await ask("GET /resale", buyer)).body).toEqual([]);
  expect((await offer(member(userId))).body).toEqual({ failure: null });
  const [listing] = (await ask("GET /resale", buyer)).body;
  expect(JSON.stringify(listing)).not.toContain(userId);
  expect((await ask("GET /resale/:id", buyer, { params: { id: listing.id } })).body).toMatchObject({ allergensAnswered: true, listing: { id: listing.id } });
});
