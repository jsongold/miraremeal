import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import { en } from "@/lib/i18n/en";
import { entryText } from "@/lib/i18n/entry-text";
import { ja } from "@/lib/i18n/ja";
import type { db as Db } from "@/lib/db";
import type { ChatEntry, Plan, Preferences, SearchConditions } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";

// 見本の食事は今日から5週間分なので、日付は今日から計算する
const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
/** 月曜の食事の注文期限（3日前の18:00） */
const DEADLINE = new Date(`${addDays(MONDAY, -3)}T18:00:00+09:00`);
const NOW = new Date(DEADLINE.getTime() - 60_000);

const PREFS: Preferences = {
  areaId: "sample", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], weeklyBudget: 4500,
  maxEffort: "heat", priorities: [],
  excludedAllergens: ["shrimp"], nutritionGoal: "protein", freshMethod: "pickup", suggestionsEnabled: true,
};
const CONDITIONS: SearchConditions = {
  mode: "plan", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], budget: 4500, kind: "fish", goal: "salt",
};

let chat: typeof Chat;
let db: typeof Db;
let userId: string;

async function newUser(): Promise<string> {
  const email = `${crypto.randomUUID()}@example.com`;
  const [user] = await db()<{ id: string }[]>`insert into profiles (email) values (${email}) returning id`;
  return user!.id;
}
const plansOf = (entries: ChatEntry[]): Plan[] =>
  entries.flatMap((e) => (e.kind === "proposal" ? [e.plan] : []));

const textOf = (entry: ChatEntry) => entryText(entry, ja);

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL が設定されていません");
  await resetDatabase(url);
  process.env.DATABASE_URL = url;
  chat = await import("@/lib/chat");
  ({ db } = await import("@/lib/db"));
});
beforeEach(async () => {
  userId = await newUser();
});
afterAll(async () => {
  await db?.().end();
});

describe("週1回のおすすめ", () => {
  it("予算とアレルギーを守り、選んだ内容を文章とカードで返す", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const entries = await chat.getChat(userId, "ja");
    expect(entries).toHaveLength(1);
    const [plan] = plansOf(entries);
    expect(plan).toMatchObject({ source: "suggestion", status: "proposed", weekStart: MONDAY, missing: 0 });
    expect(plan!.lines.map((l) => l.offer.pickupDate)).toEqual([0, 1, 2, 3, 4].map((d) => addDays(MONDAY, d)));
    expect(plan!.lines.every((l) => !l.offer.allergens.includes("shrimp"))).toBe(true);
    expect(plan!.total).toBeLessThanOrEqual(4500);
    expect(textOf(entries[0]!)).toContain("昼ごはんを5食選びました。予算の4,500円以内です。えびを除いています。");
    expect(textOf(entries[0]!)).not.toMatch(/[!！]/);
  });

  it("同時に呼ばれても、提案もチャットも1つだけ作る", async () => {
    await Promise.all(Array.from({ length: 5 }, () => chat.ensureWeeklySuggestion(userId, PREFS, NOW)));
    expect(await chat.getChat(userId, "ja")).toHaveLength(1);
    const rows = await db()`select id from proposals where user_id = ${userId}`;
    expect(rows).toHaveLength(1);
  });

  it("見送った週は、もう一度すすめない", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    await chat.dismissProposal(userId, plan!.proposalId);
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    expect(plansOf(await chat.getChat(userId, "ja")).map((p) => p.status)).toEqual(["dismissed"]);
  });

  it("月曜の期限を過ぎたら、全部の日がそろう次の週にする", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, DEADLINE);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    expect(plan!.weekStart).toBe(addDays(MONDAY, 7));
    expect(plan!.lines.every((l) => l.offer.orderDeadline > DEADLINE)).toBe(true);
  });

  it("希望していない人や、合う食事がない人には作らない", async () => {
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, suggestionsEnabled: false }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, excludedAllergens: ["soy"] }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, areaId: "elsewhere" }, NOW);
    expect(await chat.getChat(userId, "ja")).toEqual([]);
  });

  it("本人の提案だけを見送れる", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    await chat.dismissProposal(await newUser(), plan!.proposalId);
    expect(plansOf(await chat.getChat(userId, "ja"))[0]!.status).toBe("proposed");
  });
});

describe("操作パネル", () => {
  it("前のおすすめを変えずに、新しい提案を足す", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const before = await chat.getChat(userId, "ja");
    await chat.searchByPanel(userId, PREFS, CONDITIONS, NOW);
    const after = await chat.getChat(userId, "ja");
    expect(after[0]).toEqual(before[0]);
    expect(after.map((e) => [e.role, e.kind])).toEqual([
      ["system", "proposal"], ["user", "request"], ["system", "proposal"],
    ]);
    expect(textOf(after[1]!)).toBe("月〜金の昼、1週間4,500円まで、魚、塩分少なめで献立をさがす");
    expect(plansOf(after)[1]).toMatchObject({ source: "panel", conditions: CONDITIONS });
  });

  it("商品は、条件に合うものを料理ごとに1件出す", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 890 }, NOW);
    const [request, result] = await chat.getChat(userId, "ja");
    expect(textOf(request!)).toBe("月〜金の昼、1食890円まで、魚、塩分少なめで商品をさがす");
    if (result?.kind !== "items") throw new Error("商品のカードが出ていません");
    // さばは900円、えびはアレルギーで外れる
    expect(result.results.offers.map((o) => o.name)).toEqual(["鮭と雑穀ごはん弁当"]);
    expect(result.results.offers[0]!.pickupDate).toBe(MONDAY);
  });

  it("予算で足りないときに伝える増額で、本当に食数が増える", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 3500 }, NOW);
    const [, result] = await chat.getChat(userId, "ja");
    const [plan] = plansOf([result!]);
    expect(plan!.missing).toBeGreaterThan(0);
    expect(textOf(result!)).toContain(`${plan!.missing}食分が足りません。`);
    const [, extra, budget, more] = textOf(result!).match(/あと([\d,]+)円増やして([\d,]+)円にすると、(\d)食増やせます/)!;
    const enough = Number(budget!.replace(",", ""));
    expect(enough - Number(extra!.replace(",", ""))).toBe(3500);

    for (const [amount, missing] of [[enough, plan!.missing - Number(more)], [enough - 100, plan!.missing]]) {
      const other = await newUser();
      await chat.searchByPanel(other, PREFS, { ...CONDITIONS, budget: amount! }, NOW);
      const [again] = plansOf(await chat.getChat(other, "ja"));
      if (amount === enough) expect(again!.missing).toBe(missing);
      else expect(again!.missing).toBeGreaterThan(plan!.missing - Number(more));
    }
  });

  it("料理の種類が足りないときは、予算のせいにしない", async () => {
    const everyMeal = { ...CONDITIONS, lunchDays: PREFS.lunchDays, dinnerDays: PREFS.lunchDays, budget: 20000 };
    await db()`
      insert into offers (menu_id, pickup_start, capacity)
      select id, ${new Date(`${MONDAY}T17:00:00+09:00`)}::timestamptz + make_interval(days => day), 20
      from menus, generate_series(0, 4) as day
      on conflict do nothing`;
    await chat.searchByPanel(userId, PREFS, everyMeal, NOW);
    const [request, result] = await chat.getChat(userId, "ja");
    expect(textOf(request!)).toContain("月〜金の昼と月〜金の夜、");
    expect(textOf(result!)).toContain("昼ごはんと夜ごはんを7食選びました。");
    // えびを除くと7品しかない
    expect(plansOf([result!])[0]!.missing).toBe(3);
    expect(textOf(result!)).toContain("3食分は、料理の種類が足りません");
    expect(textOf(result!)).not.toContain("増やせます");
  });

  it("1件も合わなければ、文章だけで伝える", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 500 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 500 }, NOW);
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => e.kind)).toEqual(["request", "no-result", "request", "no-result"]);
    expect(textOf(entries[1]!)).toContain("1食の予算を880円にすると見つかります。");
  });
});

describe("getChat", () => {
  it("最新の版だけを、提案したときの価格で見せる", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [first] = plansOf(await chat.getChat(userId, "ja"));
    const kept = first!.lines[0]!;
    await db()`update proposals set status = 'superseded' where id = ${first!.proposalId}`;
    const [second] = await db()<{ id: string }[]>`
      insert into proposals (group_id, version, user_id, source, week_start, conditions)
      select group_id, 2, user_id, source, week_start, conditions
      from proposals where id = ${first!.proposalId} returning id`;
    await db()`insert into proposal_lines (proposal_id, offer_id, price, score)
      values (${second!.id}, ${kept.offer.id}, 123, 50)`;
    const plans = plansOf(await chat.getChat(userId, "ja"));
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ proposalId: second!.id, status: "proposed", total: 123, missing: 4 });
  });

  it("文章をそのまま保存し、操作パネルを案内する。ほかの人には見えない", async () => {
    const text = "  水曜は魚\n<b>'; drop table--</b> 🍱 ";
    await chat.sendText(userId, text);
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => [e.role, e.kind])).toEqual([["user", "text"], ["system", "guide"]]);
    expect(textOf(entries[0]!)).toBe(text);
    expect(await chat.getChat(await newUser(), "ja")).toEqual([]);
  });

  it("過去の会話も、料理名とアレルゲン名ごと、選んだ言語で出す", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 3500 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 890 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 500 }, NOW);
    await chat.sendText(userId, "I want fish");
    const entries = await chat.getChat(userId, "en");
    const texts = entries.map((entry) => entryText(entry, en));
    expect(texts[0]).toContain("Here are 5 meals (lunch) for the week of");
    expect(texts[0]).toContain("within your ¥4,500 budget. Excluded allergens: Shrimp.");
    expect(texts[1]).toBe("Find a meal plan: Mon–Fri lunch, up to ¥3,500 a week, fish, low in salt");
    const names = plansOf(entries).flatMap((plan) => plan.lines.map((l) => l.offer.name));
    expect([...texts, ...names].join()).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
  });

  it("訳のない料理は、お店が登録した名前で出す", async () => {
    await db()`update menus set name_translations = '{}' where name = 'さばの塩焼き弁当'`;
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 900 }, NOW);
    const [, result] = await chat.getChat(userId, "en");
    if (result?.kind !== "items") throw new Error("商品のカードが出ていません");
    expect(result.results.offers.map((o) => o.name).sort()).toEqual([
      "Salmon and mixed grain bento", "さばの塩焼き弁当",
    ]);
  });
});
