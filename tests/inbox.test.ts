import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Inbox from "@/lib/inbox";
import type * as Drafts from "@/lib/order-draft";
import type { Preferences } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";

const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
const NOW = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);
const PREFS: Preferences = {
  areaId: "sample", days: [0, 1], mealBudget: 1200, maxEffort: "heat", priorities: [],
  excludedAllergens: [], nutritionGoal: "balance", receive: [], suggestionsEnabled: true,
};
const NO_TAPS = { swapped: [], allergensAnswered: false };

describe("inbox", () => {
  let db: typeof Db;
  let inbox: typeof Inbox;
  let chat: typeof Chat;
  let draft: typeof Drafts;
  beforeAll(async () => {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("TEST_DATABASE_URL is not set");
    await resetDatabase(url);
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    inbox = await import("@/lib/inbox");
    chat = await import("@/lib/chat");
    draft = await import("@/lib/order-draft");
  });
  afterAll(() => db().end());

  const newUser = async () => (await db()<{ id: string }[]>`insert into profiles default values returning id`)[0]!.id;
  const orders = (userId: string) => chat.getInOrders(userId, PREFS, "ja", NOW);
  const unread = async (userId: string) => inbox.countUnread(userId, PREFS, await orders(userId), NOW);

  it("counts a message until it is read, and a deadline as a new one", async () => {
    const [userId, other] = [await newUser(), await newUser()];
    expect(await unread(userId)).toBe(1);
    expect(await inbox.markRead(userId, PREFS, await orders(userId), NOW)).toBe(true);
    expect(await inbox.markRead(userId, PREFS, await orders(userId), NOW)).toBe(false);
    expect([await unread(userId), await unread(other)]).toEqual([0, 1]);

    const { meals } = await chat.planWeek(PREFS, NO_TAPS, await orders(userId), "ja", NOW);
    expect(await draft.addPlaced(userId, PREFS, meals.map((m) => ({ date: m.date, offerIds: m.dishes.map((d) => d.id) })), NOW)).toBeNull();
    expect(inbox.firstDeadline(await orders(userId), NOW)).not.toBeNull();
    expect(await unread(userId)).toBe(1);
  });

  it("keeps one reaction to a set, which can be taken back, for its user only", async () => {
    const [userId, other] = [await newUser(), await newUser()];
    const { meals } = await chat.planWeek(PREFS, NO_TAPS, await orders(userId), "ja", NOW);
    const set = inbox.pastSet(meals);
    await inbox.store(userId, { ...set, reaction: "good" });
    await inbox.store(userId, { ...set, reaction: "bad" });
    expect(await inbox.getInbox(userId)).toMatchObject({ past: [{ key: set.key, reaction: "bad" }] });
    expect(await inbox.setReaction(other, set.key, "good")).toBe(false);
    expect(await inbox.setReaction(userId, set.key, null)).toBe(true);
    const { past, reactions } = await inbox.getInbox(userId);
    expect(past).toHaveLength(1);
    expect(reactions.get(set.key)).toBeNull();
    expect((await inbox.getInbox(other)).past).toEqual([]);
  });
});
