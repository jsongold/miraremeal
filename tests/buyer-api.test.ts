import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type Answer, type Key, type Options, toRequest } from "@/api/call";
import type { handle as Handle } from "@/api/handle";
import { ADDRESS, setUp } from "./order-helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

let t: Awaited<ReturnType<typeof setUp>>, handle: typeof Handle;
beforeAll(async () => {
  t = await setUp();
  process.env.AUTH_MODE = "dev";
  delete process.env.VERCEL;
  ({ handle } = await import("@/api/handle"));
});
beforeEach(() => jar.clear());
afterAll(async () => { await t?.sql.end(); });

/** Asks as the person whose cookies are in the jar, as a browser would */
async function call(key: Key, options: Options = {}) {
  const { url, init } = toRequest(key, options);
  const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  const response = await handle(new Request(`http://app.test${url}`, { ...init, headers: { host: "app.test", origin: "http://app.test", cookie } }));
  return { status: response.status, body: await response.json() };
}
async function ask<K extends Key>(key: K, options?: Options): Promise<Answer<K>> {
  const { status, body } = await call(key, options);
  expect({ key, status, error: status === 200 ? null : body }).toEqual({ key, status: 200, error: null });
  return body;
}
const refused = (status: number, code: string) => ({ status, body: { error: { code } } });
const signUp = () => ask("POST /login", { body: { email: `${crypto.randomUUID()}@example.com` } });

it("lets someone without a login look around, and starts a guest with the first like", async () => {
  const { offers, nearby, likes } = await ask("GET /dishes");
  expect(offers.length).toBeGreaterThan(0);
  expect(nearby.every(({ offer }) => offer.method === "pickup")).toBe(true);
  expect(likes).toEqual([]);
  expect((await ask("GET /items/:id", { params: { id: offers[0]!.id } })).item.name).toBe(offers[0]!.name);
  expect((await ask("GET /week")).draft).toBeNull();
  expect(jar.size).toBe(0);

  const { menuId } = offers[0]!;
  await ask("POST /likes/:id", { params: { id: menuId }, body: { liked: true } });
  expect(jar.size).toBe(1);
  expect((await ask("GET /dishes")).likes).toEqual([menuId]);
  expect((await ask("GET /me")).email).toBeNull();
  await ask("POST /likes/:id", { params: { id: menuId }, body: { liked: false } });
  expect((await ask("GET /dishes")).likes).toEqual([]);
  expect(await call("POST /likes/:id", { params: { id: crypto.randomUUID() }, body: { liked: true } })).toEqual(refused(404, "notFound"));
});

it("tells what the conditions of an address find", async () => {
  const cheap = await ask("GET /dishes", { query: { price: "800", sort: "price" } });
  expect(cheap.offers.every(({ price }) => price <= 800)).toBe(true);
  expect(cheap.nearby).toEqual([]);
});

it("saves preferences, and tells an empty answer about allergens from none", async () => {
  await ask("POST /preferences", { body: { change: { receive: ["pickup"] } } });
  expect(await ask("GET /me")).toMatchObject({ prefs: { receive: ["pickup"] }, allergensAnswered: false });
  await ask("POST /preferences", { body: { change: { excludedAllergens: [] }, noAllergens: true } });
  expect((await ask("GET /me")).allergensAnswered).toBe(true);
  expect(await call("POST /preferences", { body: { change: { days: [] } } })).toEqual(refused(400, "noDays"));
  expect((await ask("GET /me")).prefs.days).not.toEqual([]);
});

it("puts a dish on a day, takes it back, and reviews the plan only after signup and the allergens", async () => {
  const { offers } = await ask("GET /dishes");
  const { menuId } = offers.find((offer) => offer.role === "set" || offer.role === "main")!;
  await ask("POST /likes/:id", { params: { id: menuId }, body: { liked: true } });
  const { draft } = await ask("GET /week");
  const date = draft!.dates[0]!;
  await ask("POST /week/place", { body: { menuId, date } });
  expect((await ask("GET /status")).dishes).toBe(1);
  await ask("POST /week/undo");
  expect((await ask("GET /status")).dishes).toBe(0);
  // Filling chooses a day on which the dish can be eaten
  await ask("POST /week/fill");
  expect(await call("POST /week/place", { body: { menuId, date: "2027-02-30" } })).toEqual(refused(400, "invalid"));

  const id = (await ask("GET /week")).draft!.proposalId!;
  const review = () => ask("GET /plans/:id/review", { params: { id } });
  expect(await review()).toEqual({ planId: id, stop: "login" });
  // The guest keeps the week after signing up
  await signUp();
  expect(await review()).toEqual({ planId: id, stop: "allergens" });
  await ask("POST /preferences", { body: { change: { excludedAllergens: [] }, noAllergens: true } });
  expect(await review()).toMatchObject({ planId: id, stop: null, review: { blocked: false }, wrong: [] });

  // Nobody else can see it, change it or price it again
  jar.clear();
  await signUp();
  expect(await ask("GET /plans/:id", { params: { id } })).toBeNull();
  expect(await ask("GET /plans/:id/review", { params: { id } })).toEqual({ planId: id, stop: "stale" });
  expect(await call("POST /plans/:id/reprice", { params: { id } })).toEqual(refused(409, "stale"));
  expect((await call("POST /plans/:id/saved", { params: { id }, body: { saved: true } })).status).toBe(409);
});

it("keeps one inbox for each person, and only does things with the set that is shown", async () => {
  const { set } = await ask("GET /inbox");
  expect(set.meals.length).toBeGreaterThan(0);
  const shown = set.meals.map((meal) => meal.dishes[0]!.id);
  await ask("POST /inbox/reactions", { body: { key: set.key, reaction: "yum", conditions: "" } });
  expect((await ask("GET /inbox")).set.reaction).toBe("yum");
  expect(await call("POST /inbox/reactions", { body: { key: "set:other", reaction: "yum", conditions: "" } })).toEqual(refused(409, "setChanged"));
  expect(await call("POST /inbox/order", { body: { shown: [...shown].reverse().concat("x"), conditions: "" } })).toEqual(refused(409, "setChanged"));

  await ask("POST /inbox/swap", { body: { shown, conditions: "" } });
  const next = await ask("GET /inbox");
  expect(next.past.map(({ key }) => key)).toContain(set.key);
  await ask("POST /inbox/order", { body: { shown: next.set.meals.map((meal) => meal.dishes[0]!.id), conditions: "" } });
  expect((await ask("GET /status")).meals).toBe(next.set.meals.length);
  await ask("POST /inbox/read");
  expect((await ask("GET /status")).unread).toBe(0);

  jar.clear();
  expect((await ask("GET /inbox")).past).toEqual([]);
});

it("keeps the address and the login to their owner", async () => {
  expect(await call("GET /address")).toEqual(refused(401, "login"));
  await signUp();
  expect((await ask("POST /address", { body: { ...ADDRESS, name: "" } })).wrong).toEqual(["name"]);
  expect(await ask("GET /address")).toBeNull();
  await ask("POST /address", { body: ADDRESS });
  expect(await ask("GET /address")).toMatchObject({ name: ADDRESS.name });
  await ask("POST /logout");
  expect(await call("GET /address")).toEqual(refused(401, "login"));
  expect(await call("POST /login", { body: { email: "nobody" } })).toEqual(refused(400, "emailInvalid"));
});

it("changes and removes a meal of a plan, and only in its newest version", async () => {
  await signUp();
  const userId = [...jar.values()][0]!.split(".")[0]!;
  const lunches = [...Map.groupBy(await t.findLunch(), (offer) => offer.date).values()].map(([first]) => first!).slice(0, 2);
  const { proposalId } = await t.addPlan(userId, lunches);
  await ask("POST /preferences", { body: { change: { maxEffort: "cook" } } });
  const params = { id: proposalId, date: lunches[0]!.date };
  const editor = (await ask("GET /plans/:id/meals/:date", { params }))!;
  expect(editor.meal.dishes[0]!.id).toBe(lunches[0]!.id);
  const taken = editor.plan.meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId));
  const other = editor.offers.find((offer) => offer.role === "set" && !taken.includes(offer.menuId))!;
  await ask("POST /plans/:id/meals/:date", { params, body: { offerIds: [other.id] } });
  const { planId } = await ask("GET /plans/:id/review", { params: { id: proposalId } });
  expect(planId).not.toBe(proposalId);
  expect((await ask("GET /plans/:id", { params: { id: planId } }))!.meals[0]!.dishes[0]!.id).toBe(other.id);
  expect(await call("POST /plans/:id/meals/:date", { params, body: { offerIds: null } })).toEqual(refused(409, "stale"));
  await ask("POST /plans/:id/meals/:date", { params: { ...params, id: planId }, body: { offerIds: null } });
  expect(await call("POST /plans/:id/meals/:date", { params, body: { offerIds: ["x"] } })).toEqual(refused(400, "invalid"));
});
