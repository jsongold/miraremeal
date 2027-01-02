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
