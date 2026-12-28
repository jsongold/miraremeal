"use server";

import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { amountsOf } from "@/lib/budget";
import { getUser, startGuest } from "@/lib/auth";
import { addToCart, getInOrders, getItem, planWeek, swapWeek } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import { FOOD_TYPES } from "@/lib/options";
import { addPlaced } from "@/lib/order-draft";
import { getPreferences, getTaps, listAllergens, listAreas, listEfforts, savePreferences, saveTaps } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { removeMeal, replaceMeal, type ReviseFailure, savePlan } from "@/lib/proposals";
import { getPanelSettings, getStrategies } from "@/lib/settings";
import type { FoodType, Level, MealSlot, Preferences } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { isId, parseSlot } from "./ids";
import { parsePreferences } from "./parse-preferences";

// Every action returns a message to show only when it fails.

/** The user and their preferences. create starts a guest with the default preferences if there are none yet */
async function requireUser({ create = false } = {}) {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const saved = user && (await getPreferences(user.id));
  if (saved) return { userId: user.id, prefs: saved };
  if (!create) redirect("/chat");
  const { prefs } = await getViewer();
  const { id: userId } = user ?? (await startGuest());
  await savePreferences(userId, prefs);
  return { userId, prefs };
}

async function run(work: Promise<unknown>, message: string): Promise<string | null> {
  try {
    await work;
  } catch (error) {
    console.error(error);
    return message;
  }
  refresh();
  return null;
}

async function readPreferences(input: Partial<Preferences>) {
  const [{ budgets }, areas, allergens, efforts] = await Promise.all([
    getPanelSettings(), listAreas(DEFAULT_LOCALE), listAllergens(DEFAULT_LOCALE), listEfforts(DEFAULT_LOCALE),
  ]);
  const ids = <T,>(list: { id: T }[]) => list.map(({ id }) => id);
  return parsePreferences(input ?? {}, { budgets: amountsOf(budgets.plan), areaIds: ids(areas), allergenIds: ids(allergens), efforts: ids(efforts) });
}

/**
 * Changes some preferences. The set in Plan starts again from them.
 * none answers that there is no allergen to leave out, which an empty list alone does not.
 */
export async function changePreferences(change: Partial<Preferences>, none = false): Promise<string | null> {
  const { userId, prefs: saved } = await requireUser({ create: true });
  const m = (await getMessages()).preferences;
  const prefs = await readPreferences({ ...saved, ...change });
  if (typeof prefs === "string") return m[prefs];
  const taps = await getTaps(userId);
  if (change.excludedAllergens) taps.allergensAnswered = prefs.excludedAllergens.length > 0 || none === true;
  return run(savePreferences(userId, prefs).then(() => saveTaps(userId, { ...taps, swapped: [] })), m.failed);
}

/** What one tap changes. swap passes over the dishes that are shown */
export type TapChange = { levels: Level[] } | { kinds: FoodType[] } | { budget: number } | { swap: true };

/** The chosen values in a fixed order, or null if anything else was sent from the browser */
function chosenOf<T>(all: readonly T[], input: unknown): T[] | null {
  const chosen = Array.isArray(input) ? all.filter((value) => input.includes(value)) : [];
  return Array.isArray(input) && chosen.length === input.length ? chosen : null;
}

/** Stores a tap. The set is built from it when the screen loads again */
export async function tap(input: TapChange): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, plan } = await getMessages();
  const taps = await getTaps(userId);
  if ("budget" in input) return changePreferences({ mealBudget: input.budget });
  if ("swap" in input) {
    const swapped = await getInOrders(userId, prefs, DEFAULT_LOCALE).then((picked) => swapWeek(prefs, taps, picked));
    return swapped ? run(saveTaps(userId, { ...taps, swapped }), m.changeFailed) : plan.noOther;
  }
  const levels = "levels" in input ? chosenOf([1, 2, 3, 4] as const, input.levels) : taps.levels;
  const kinds = "kinds" in input ? chosenOf(FOOD_TYPES, input.kinds) : taps.kinds;
  if (!levels || !kinds) return m.changeFailed;
  return run(saveTaps(userId, { ...taps, levels, kinds, swapped: [] }), m.changeFailed);
}

/** Puts the set in Orders on its days, if it is still the one that was shown (offer IDs of the mains) */
export async function orderSet(shown: string[]): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, plan } = await getMessages();
  try {
    const picked = await getInOrders(userId, prefs, DEFAULT_LOCALE);
    const { meals } = await planWeek(prefs, await getTaps(userId), picked, DEFAULT_LOCALE);
    const same = Array.isArray(shown) && meals.length > 0 && meals.map((meal) => meal.dishes[0]!.id).join() === shown.join();
    const failure = same && (await addPlaced(userId, prefs,
      meals.map(({ date, mealTime, dishes }) => ({ slot: { date, mealTime }, offerIds: dishes.map((d) => d.id) }))));
    if (!same || failure) {
      refresh();
      return plan.setChanged;
    }
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  redirect("/orders");
}

/** Puts an item in the current suggestion and shows it in Plan. inChat keeps the sheet out of the history */
export async function putInCart(inChat: boolean, offerId: string): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, talk, cards } = await getMessages();
  try {
    const item = isId(offerId) ? await getItem(offerId) : null;
    if (!item) return m.changeFailed;
    const problem = await addToCart(userId, prefs, item);
    if (problem && problem !== "already") {
      const reason = problem in talk.cartProblems
        ? talk.cartProblems[problem as keyof typeof talk.cartProblems] : cards.failures[problem as ReviseFailure];
      return `${talk.notPlaced(item.name)}${reason}`;
    }
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  redirect("/chat", inChat ? RedirectType.replace : RedirectType.push);
}

/** Changes a proposal. Returns the reason if it could not */
async function change(work: () => Promise<ReviseFailure | null>, failed: string): Promise<string | null> {
  const m = await getMessages();
  let failure: ReviseFailure | null;
  try {
    failure = await work();
  } catch (error) {
    console.error(error);
    return failed;
  }
  if (failure) return m.cards.failures[failure];
  refresh();
  return null;
}

export async function save(proposalId: string, saved: boolean): Promise<string | null> {
  const { userId } = await requireUser();
  const m = (await getMessages()).chat;
  if (!isId(proposalId) || typeof saved !== "boolean") return m.changeFailed;
  if (saved && needsRegistration((await getStrategies()).registration, "save") && !(await getUser())?.email) {
    redirect("/login");
  }
  return change(() => savePlan(userId, proposalId, saved), m.changeFailed);
}

/**
 * Replaces a meal with the chosen dishes and returns to the plan. Removes the meal if offerIds is null.
 */
export async function changeMeal(
  proposalId: string, groupId: string, slot: MealSlot, offerIds: string[] | null,
): Promise<string | null> {
  const { userId, prefs } = await requireUser();
  const m = (await getMessages()).meal;
  const parsed = parseSlot(`${slot?.date}-${slot?.mealTime}`);
  const validIds = offerIds === null || (Array.isArray(offerIds) && offerIds.length <= 3 && offerIds.every(isId));
  if (!isId(proposalId) || !isId(groupId) || !parsed || !validIds) return m.failed;
  const message = await change(
    () => (offerIds ? replaceMeal(userId, prefs, proposalId, parsed, offerIds) : removeMeal(userId, proposalId, parsed)),
    m.failed,
  );
  return message ?? redirect(`/chat#${groupId}`);
}
