import { existsSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { db as Db } from "@/lib/db";
import { type DishFields, EMPTY_DISH, missingOf, parseDish } from "@/lib/dish-fields";
import type * as Dishes from "@/lib/dishes";
import type * as SecondFactor from "@/lib/second-factor";
import { base32, codeAt, matchCode, stepOf } from "@/lib/totp";
import { resetDatabase } from "../scripts/reset";

const SHOP = { userId: "40000000-0000-4000-8000-000000000001", providerId: "10000000-0000-4000-8000-000000000001" };
const OTHER = { ...SHOP, providerId: "10000000-0000-4000-8000-000000000002" };
const FULL: Partial<DishFields> = {
  name: "試作弁当", kind: "meat", level: 4, role: "set", price: 850, grams: 400, dailyCount: 10, ingredients: "米、鶏肉",
  allergens: ["chicken"], allergensConfirmed: true, kcal: 500, protein: 20.5, fat: 10, carbs: 60, salt: 2, storageId: "chilled", consumeHours: 5,
};
let db: typeof Db;
let dishes: typeof Dishes;
let factor: typeof SecondFactor;

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  Object.assign(process.env, { DATABASE_URL: url, AUTH_SECRET: "test" });
  ({ db } = await import("@/lib/db"));
  dishes = await import("@/lib/dishes");
  factor = await import("@/lib/second-factor");
});
afterAll(async () => { await db?.().end(); });

const add = async (fields: Partial<DishFields>) => (await dishes.addDrafts(SHOP, [fields]))[0]!;

it("lists what a dish lacks, and refuses values that make no sense", () => {
  expect(missingOf({ ...EMPTY_DISH, name: "x" })).toEqual(
    ["kind", "level", "role", "price", "grams", "dailyCount", "storageId", "consumeHours", "ingredients", "allergens", "nutrition"]);
  expect(missingOf({ ...EMPTY_DISH, ...FULL })).toEqual([]);
  expect(missingOf({ ...EMPTY_DISH, ...FULL, needsCooking: true })).toEqual(["cookingSteps"]);
  expect(parseDish({ price: 0, kcal: 1.5, status: "published", allergens: ["x"] }, ["egg"]))
    .toEqual({ wrong: ["price", "kcal", "status", "allergens"] });
  expect(parseDish({ name: " 弁当 ", salt: 1.5, price: null }, [])).toEqual({ dish: { name: "弁当", salt: 1.5, price: null } });
});

it("cannot be sold until everything is filled in", async () => {
  const id = await add({ name: "照り焼き弁当", price: 850 });
  const sell = () => dishes.changeDishes(SHOP, [{ id, set: { status: "published" } }]);
  expect(await sell()).toMatchObject({ error: "incomplete", missing: expect.arrayContaining(["ingredients", "allergens", "nutrition"]) });
  expect(await dishes.changeDishes(SHOP, [{ id, set: FULL }])).toHaveProperty("batchId");
  expect(await sell()).toHaveProperty("batchId");
  // Not even by writing to the table
  await expect(db()`update menus set price = null where id = ${id}`).rejects.toThrow("menus_complete");
});

it("asks for the allergens again when the ingredients change", async () => {
  const id = await add(FULL);
  await dishes.changeDishes(SHOP, [{ id, set: { ingredients: "米、えび" } }]);
  expect((await dishes.getDish(SHOP.providerId, id))!.allergensConfirmed).toBe(false);
  await dishes.changeDishes(SHOP, [{ id, set: { allergensConfirmed: true } }, ]);
  await dishes.changeDishes(SHOP, [{ id, set: { status: "published" } }]);
  expect(await dishes.changeDishes(SHOP, [{ id, set: { allergens: ["shrimp"] } }])).toMatchObject({ missing: ["allergens"] });
  expect(await dishes.changeDishes(SHOP, [{ id, set: { allergens: ["shrimp"], allergensConfirmed: true } }])).toHaveProperty("batchId");
});

it("changes several dishes together or not at all, and takes it back once", async () => {
  const [a, b] = [await add(FULL), await add(FULL)];
  const price = async (id: string) => (await dishes.getDish(SHOP.providerId, id))!.price;
  expect(await dishes.changeDishes(SHOP, [{ id: a, set: { price: 900 }, seen: { price: 850 } }, { id: b, set: { price: 900 }, seen: { price: 1 } }]))
    .toEqual({ error: "changed" });
  expect(await price(a)).toBe(850);
  const done = await dishes.changeDishes(SHOP, [a, b].map((id) => ({ id, set: { price: 900 } })), "chat");
  if (!("batchId" in done)) throw new Error("not changed");
  expect(await dishes.undoChanges(OTHER, done.batchId)).toEqual({ error: "gone" });
  expect(await dishes.undoChanges(SHOP, done.batchId)).toHaveProperty("batchId");
  expect([await price(a), await price(b)]).toEqual([850, 850]);
  expect(await dishes.undoChanges(SHOP, done.batchId)).toEqual({ error: "changed" });
});

it("never touches or shows a dish of another shop", async () => {
  const id = await add(FULL);
  expect(await dishes.getDish(OTHER.providerId, id)).toBeNull();
  expect(await dishes.changeDishes(OTHER, [{ id, set: { price: 1 } }])).toEqual({ error: "gone" });
});

it("makes the codes of RFC 6238, and takes each only once", () => {
  const secret = Buffer.from("12345678901234567890");
  const at = (seconds: number) => new Date(seconds * 1000);
  expect(base32(secret)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  expect([59, 1111111109, 20000000000].map((t) => codeAt(secret, stepOf(at(t))))).toEqual(["287082", "081804", "353130"]);
  expect(matchCode(secret, "287082", at(89), 0)).toBe(1);
  expect(matchCode(secret, "287082", at(89), 1)).toBeNull();
  expect(matchCode(secret, "287082", at(120), 0)).toBeNull();
});

it("registers an app with a right code, and locks after five wrong ones", async () => {
  const secret = (await factor.getSetupSecret(SHOP.userId))!;
  expect(await factor.getSetupSecret(SHOP.userId)).toEqual(secret);
  const now = new Date();
  const code = codeAt(secret, stepOf(now));
  expect(await factor.checkCode(SHOP.userId, code, now)).toBe("ok");
  expect(await factor.getSetupSecret(SHOP.userId)).toBeNull();
  const tries = [];
  for (let i = 0; i < 5; i++) tries.push(await factor.checkCode(SHOP.userId, code, now));
  expect(tries).toEqual(["wrong", "wrong", "wrong", "wrong", "locked"]);
  const later = new Date(now.getTime() + 16 * 60_000);
  expect(await factor.checkCode(SHOP.userId, codeAt(secret, stepOf(now) + 1), now)).toBe("locked");
  expect(await factor.checkCode(SHOP.userId, codeAt(secret, stepOf(later)), later)).toBe("ok");
});
