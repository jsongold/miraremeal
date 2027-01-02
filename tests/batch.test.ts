import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import samples from "../scripts/samples.json";
import type { handle as Handle } from "@/api/handle";
import { type Key, toRequest } from "@/api/call";
import { setUp } from "./order-helpers";

let t: Awaited<ReturnType<typeof setUp>>, handle: typeof Handle;
beforeAll(async () => {
  t = await setUp();
  Object.assign(process.env, { BATCH_SECRET: "key", AUTH_MODE: "" });
  ({ handle } = await import("@/api/handle"));
});
afterAll(async () => { await t?.sql.end(); });

async function ask(key: Key, body: Record<string, unknown>, secret = "key") {
  const { url, init } = toRequest(key, { body });
  const response = await handle(new Request(`http://app.test${url}`, { ...init, headers: { host: "app.test", authorization: `Bearer ${secret}` } }));
  return { status: response.status, body: await response.json() };
}
const { shops, dishes, plans } = samples;
const sampleIds = shops.map((s) => s.id);
const load = async () => [
  await ask("POST /batch/shops", { shops }), await ask("POST /batch/dishes", { dishes: dishes.slice(0, 30) }),
  await ask("POST /batch/dishes", { dishes: dishes.slice(30) }), await ask("POST /batch/plans", { plans }),
].map((r) => r.body.added?.length ?? r.body);
const remove = () => ask("DELETE /batch/shops", { ids: sampleIds });
const count = async (table: string) => (await t.sql`select count(*)::integer as n from ${t.sql(table)}`)[0]!.n;

const REAL = { id: "60000000-0000-4000-8000-000000000001", name: "Real shop", area: shops[0]!.area, address: "1", contact: "1" };
const realDish = (n: number, more = {}) => ({ id: `60000000-0000-4000-8000-00000000010${n}`, shopId: REAL.id, name: `Dish ${n}`, price: 800, ...more });

beforeEach(async () => { await remove(); });

it("only answers a program that has the secret", async () => {
  expect(await ask("POST /batch/shops", { shops }, "other")).toEqual({ status: 401, body: { error: { code: "key" } } });
  delete process.env.BATCH_SECRET;
  expect((await ask("POST /batch/shops", { shops }, "undefined")).status).toBe(401);
  process.env.BATCH_SECRET = "key";
});

it("loads the samples in batches, skips them the second time, and removes them with their orders", async () => {
  const before = await count("ledger");
  expect(await load()).toEqual([5, 30, 22, plans.length]);
  expect(await load()).toEqual([0, 0, 0, 0]);
  const order = await t.addOrder((await t.findLunch()).slice(0, 2));
  expect(await count("ledger")).toBeGreaterThan(before);
  expect(await remove()).toEqual({ status: 200, body: { removed: expect.arrayContaining(sampleIds) } });
  for (const table of ["menus", "offers", "plans", "rights", "orders", "payments", "ledger", "proposals"]) expect([table, await count(table)]).toEqual([table, 0]);
  // The buyer stays, and records can again not be deleted
  expect(await t.sql`select from profiles where id = ${order.userId}`).toHaveLength(1);
  expect(await load()).toEqual([5, 30, 22, plans.length]);
  await t.addOrder((await t.findLunch()).slice(0, 1));
  await expect(t.sql`delete from ledger`).rejects.toThrow("append-only");
});

it("stores all of a batch or nothing, and says what is wrong", async () => {
  await ask("POST /batch/shops", { shops });
  const bad = [dishes[0]!, { ...dishes[1]!, price: -1, kind: "soup" }];
  expect(await ask("POST /batch/dishes", { dishes: bad })).toEqual({ status: 400, body: { error: { code: "wrong", item: 1, fields: ["kind", "price"] } } });
  expect(await count("menus")).toBe(0);
  expect((await ask("POST /batch/dishes", { dishes: Array(51).fill(dishes[0]) })).status).toBe(400);
});

it("never puts a dish of a real shop on sale, and never removes that shop", async () => {
  expect((await ask("POST /batch/shops", { shops: [REAL] })).body).toEqual({ added: [REAL.id] });
  expect((await t.sql`select status, is_sample from providers where id = ${REAL.id}`)[0]).toEqual({ status: "applied", isSample: false });
  for (const more of [{ status: "published" }, { allergensConfirmed: true }]) {
    expect((await ask("POST /batch/dishes", { dishes: [realDish(1, more)] })).body.error).toMatchObject({ code: "wrong", item: 0, fields: Object.keys(more) });
  }
  expect((await ask("POST /batch/dishes", { dishes: [realDish(1), realDish(2)] })).body.added).toHaveLength(2);
  expect(await t.sql`select from menus where provider_id = ${REAL.id} and status = 'draft'`).toHaveLength(2);
  expect(await ask("DELETE /batch/shops", { ids: [...sampleIds, REAL.id] })).toEqual({ status: 409, body: { error: { code: "notSample" } } });
});

it("deletes nothing if an order also has a dish of a real shop", async () => {
  await load();
  const { orderId } = await t.addOrder((await t.findLunch()).slice(0, 2));
  const [right] = await t.sql`select id, offer_id from rights where order_id = ${orderId} limit 1`;
  const real = realDish(1).id;
  const [offer] = await t.sql`insert into offers (menu_id, method, pickup_start, capacity) values (${real}, 'pickup', now(), 5) returning id`;
  await t.sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update rights set offer_id = ${offer!.id} where id = ${right!.id}`;
  });
  const before = await count("ledger");
  expect(await remove()).toMatchObject({ status: 409, body: { error: { code: "inUse" } } });
  expect([await count("ledger"), await count("providers")]).toEqual([before, 6]);
  // So that the next test run starts clean
  await t.sql.begin(async (tx) => { await tx`set local session_replication_role = replica`; await tx`update rights set offer_id = ${right!.offerId} where id = ${right!.id}`; });
});
