"use server";

import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { amountsOf } from "@/lib/budget";
import { getUser, startGuest } from "@/lib/auth";
import { addToCart, buildSuggestion, followPreferences, getItem, weeklyConditions } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import { getPreferences, getTaps, listAllergens, listAreas, listEfforts, savePreferences, saveTaps } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { sameSlot } from "@/lib/planner";
import { getCurrentPlan, removeMeal, replaceMeal, type ReviseFailure, savePlan } from "@/lib/proposals";
import { getPanelSettings, getStrategies } from "@/lib/settings";
import type { CardName, Level, MealSlot, Preferences, Taps } from "@/lib/types";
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
 * Changes some preferences, and the suggestion that is not saved with them.
 * none answers that there is no allergen to leave out, which an empty list alone does not.
 */
export async function changePreferences(change: Partial<Preferences>, none = false): Promise<string | null> {
  const { userId, prefs: saved } = await requireUser({ create: true });
  const m = (await getMessages()).preferences;
  const prefs = await readPreferences({ ...saved, ...change });
  if (typeof prefs === "string") return m[prefs];
  const taps = await getTaps(userId);
  if (change.excludedAllergens) taps.allergensAnswered = prefs.excludedAllergens.length > 0 || none === true;
  return (await run(savePreferences(userId, prefs).then(() => saveTaps(userId, taps)), m.failed))
    ?? run(followPreferences(userId, prefs, taps, change), m.followFailed);
}

/** What one tap changes. none answers that there is nothing to leave out */
export type TapChange =
  | { dish: string; mark: "like" | "avoid" | null }
  | { levels: Level[] }
  | { fat: Taps["fat"] }
  | { budget: number }
  | { allergens: string[]; none?: boolean };

const CARDS: readonly CardName[] = ["dishes", "more", "types", "fat", "budget", "allergens"];
/** More liked or avoided dishes than this push out the oldest */
const MAX_DISHES = 50;

/** The dish moves to the end of the list for the mark, and out of the other one */
function mark(taps: Taps, menuId: string, as: "like" | "avoid" | null): Taps {
  const without = (list: string[]) => list.filter((id) => id !== menuId);
  const withIt = (list: string[]) => [...without(list), menuId].slice(-MAX_DISHES);
  return {
    ...taps,
    likes: as === "like" ? withIt(taps.likes) : without(taps.likes),
    avoids: as === "avoid" ? withIt(taps.avoids) : without(taps.avoids),
  };
}

/** Applies a tap that was sent from the browser. null if anything is wrong */
function applyTap(taps: Taps, input: TapChange): { taps: Taps; prefs: Partial<Preferences> } | null {
  if ("dish" in input) {
    return isId(input.dish) && ["like", "avoid", null].includes(input.mark) ? { taps: mark(taps, input.dish, input.mark), prefs: {} } : null;
  }
  if ("levels" in input) {
    if (!Array.isArray(input.levels)) return null;
    const levels = ([1, 2, 3, 4] as const).filter((level) => input.levels.includes(level));
    return levels.length === input.levels.length ? { taps: { ...taps, levels }, prefs: {} } : null;
  }
  if ("fat" in input) return ["light", "rich", null].includes(input.fat) ? { taps: { ...taps, fat: input.fat }, prefs: {} } : null;
  if ("budget" in input) return { taps, prefs: { mealBudget: input.budget } };
  if (!Array.isArray(input.allergens)) return null;
  return {
    taps: { ...taps, allergensAnswered: input.allergens.length > 0 || input.none === true },
    prefs: { excludedAllergens: input.allergens },
  };
}

/**
 * Stores a tap and builds the suggestion again. done is the card that is finished with it, or skipped when there is no change.
 */
export async function tap(input: TapChange | null, done: CardName | null): Promise<string | null> {
  const { userId, prefs: saved } = await requireUser({ create: true });
  const m = (await getMessages()).chat;
  const before = await getTaps(userId);
  const next = input ? applyTap(before, input) : { taps: before, prefs: {} };
  if (!next || (done !== null && !CARDS.includes(done))) return m.changeFailed;
  const prefs = await readPreferences({ ...saved, ...next.prefs });
  if (typeof prefs === "string") return m.changeFailed;
  const taps = { ...next.taps, done: CARDS.filter((card) => card === done || before.done.includes(card)) };
  try {
    if (Object.keys(next.prefs).length > 0) await savePreferences(userId, prefs);
    await saveTaps(userId, taps);
    if (input) await buildSuggestion(userId, prefs, weeklyConditions(prefs, taps));
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  refresh();
  return null;
}

/** Stores the week shown before anything was stored, and opens its review, after the allergens if they were never answered */
export async function reviewPreview(): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const failed = (await getMessages()).chat.changeFailed;
  const taps = await getTaps(userId);
  let proposalId: string | null;
  try {
    proposalId = await buildSuggestion(userId, prefs, weeklyConditions(prefs, taps));
  } catch (error) {
    console.error(error);
    return failed;
  }
  if (!proposalId) return failed;
  const review = `/checkout/${proposalId}`;
  redirect(taps.allergensAnswered ? review : allergensPath(review));
}

/** Puts an item in the current suggestion and shows it in Plan. inChat keeps the sheet out of the history */
export async function putInCart(inChat: boolean, offerId: string): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, talk, cards } = await getMessages();
  try {
    const item = isId(offerId) ? await getItem(offerId) : null;
    if (!item) return m.changeFailed;
    const taps = mark(await getTaps(userId), item.menuId, "like");
    const problem = await addToCart(userId, prefs, taps, item);
    if (problem && problem !== "already") {
      const reason = problem in talk.cartProblems
        ? talk.cartProblems[problem as keyof typeof talk.cartProblems] : cards.failures[problem as ReviseFailure];
      return `${talk.notPlaced(item.name)}${reason}`;
    }
    await saveTaps(userId, taps);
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
 * Replaces a meal with the chosen dishes and returns to the suggestion. Removes the meal if offerIds is null.
 * A dish chosen by hand counts as liked and one taken out as avoided, so that the next tap does not undo it.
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
    async () => {
      const old = (await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE))?.meals.find((meal) => sameSlot(meal, parsed));
      const failure = await (offerIds
        ? replaceMeal(userId, prefs, proposalId, parsed, offerIds)
        : removeMeal(userId, proposalId, parsed));
      const added = offerIds?.[0] ? await getItem(offerIds[0]) : null;
      const removed = old?.dishes[0]?.menuId;
      if (failure || !removed || removed === added?.menuId) return failure;
      const taps = mark(await getTaps(userId), removed, "avoid");
      await saveTaps(userId, added ? mark(taps, added.menuId, "like") : taps);
      return null;
    },
    m.failed,
  );
  return message ?? redirect(`/chat#${groupId}`);
}
