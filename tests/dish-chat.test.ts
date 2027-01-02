import { expect, it } from "vitest";
import { readChat, suggestAllergens } from "@/lib/dish-chat";
import { type Dish, EMPTY_DISH } from "@/lib/dish-fields";

const dish = (id: string, name: string, over: Partial<Dish> = {}): Dish =>
  ({ ...EMPTY_DISH, id, name, price: 900, dailyCount: 10, status: "published", ...over });
const DISHES = [dish("a", "さばの塩焼き弁当"), dish("b", "さばの味噌煮"), dish("c", "鮭と雑穀ごはん弁当", { price: 880 }), dish("d", "下書き", { status: "draft" })];
const changes = (text: string) => readChat(text, DISHES).changes.map((c) => [c.id, c.field, c.from, c.to]);

it("makes drafts, with what was written only", () => {
  expect(readChat("鶏の照り焼き弁当　８５０円　1日10食\n原材料：米、鶏肉、しょうゆ\n豚しゃぶ弁当 1,000円", DISHES).drafts).toEqual([
    { name: "鶏の照り焼き弁当", price: 850, dailyCount: 10, ingredients: "米、鶏肉、しょうゆ" }, { name: "豚しゃぶ弁当", price: 1000 },
  ]);
});

it("changes the price, the count and whether it is sold", () => {
  expect(changes("塩焼きを950円に")).toEqual([["a", "price", 900, 950]]);
  expect(changes("鮭の価格を50円値下げ")).toEqual([["c", "price", 880, 830]]);
  expect(changes("鮭は1日20食にして")).toEqual([["c", "dailyCount", 10, 20]]);
  expect(changes("鮭を停止")).toEqual([["c", "status", "published", "stopped"]]);
  expect(changes("さばの塩焼き弁当 950円")).toEqual([["a", "price", 900, 950]]);
  expect(changes("全部を50円値上げ")).toEqual([["a", "price", 900, 950], ["b", "price", 900, 950], ["c", "price", 880, 930]]);
  expect(changes("鮭を880円に")).toEqual([]);
});

it("asks instead of guessing", () => {
  expect(readChat("さばを950円に", DISHES)).toMatchObject({ changes: [], unclear: [{ names: ["さばの塩焼き弁当", "さばの味噌煮"] }] });
  expect(readChat("うなぎを停止\nこんにちは\n950円に", DISHES)).toMatchObject({ changes: [], drafts: [], unread: ["うなぎを停止", "こんにちは", "950円に"] });
});

it("suggests allergens from the ingredients", () => {
  const list = [["wheat", "小麦"], ["egg", "卵"], ["soy", "大豆"], ["shrimp", "えび"]].map(([id, name]) => ({ id: id!, name: name!, required: true }));
  expect(suggestAllergens("米、鶏肉、しょうゆ、卵", list)).toEqual(["wheat", "egg", "soy"]);
});
