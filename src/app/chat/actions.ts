"use server";

import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { amountsOf } from "@/lib/budget";
import { getUser, startGuest } from "@/lib/auth";
import { getInOrders, planWeek, swapWeek } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import { deadlineKey, doneKey, firstDeadline, markRead, pastSet, type Reaction, REACTIONS, setKey, setReaction, store } from "@/lib/inbox";
import { addPlaced } from "@/lib/order-draft";
import { getPreferences, getTaps, listAllergens, listAreas, listEfforts, savePreferences, saveTaps } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { removeMeal, replaceMeal, type ReviseFailure, savePlan } from "@/lib/proposals";
import type { SearchQuery } from "@/lib/search";
import { getPanelSettings, getStrategies } from "@/lib/settings";
import type { DateString, Preferences } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { isId, parseDate } from "./ids";
import { readConditions } from "./read-conditions";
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

/** The conditions the set was picked with, sent from the browser as in an address */
const conditionsOf = (sent: string) => readConditions(Object.fromEntries(new URLSearchParams(String(sent))));

/** The set of dishes there is now. null if it is no longer the one that was shown (offer IDs of the mains) */
async function shownSet(userId: string, prefs: Preferences, shown: string[], only: SearchQuery) {
  const picked = await getInOrders(userId, prefs, DEFAULT_LOCALE);
  const taps = await getTaps(userId);
  const { meals } = await planWeek(prefs, taps, picked, DEFAULT_LOCALE, new Date(), only);
  const same = Array.isArray(shown) && meals.length > 0 && meals.map((meal) => meal.dishes[0]!.id).join() === shown.join();
  return same ? { meals, picked, taps } : null;
}

/** Does something with the set that is shown, and loads it again. Returns why it could not */
async function withSet(
  shown: string[], conditions: string,
  work: (set: NonNullable<Awaited<ReturnType<typeof shownSet>>> & { userId: string; prefs: Preferences; only: SearchQuery }) => Promise<string | null>,
): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, plan } = await getMessages();
  let message: string | null;
  try {
    const only = await conditionsOf(conditions);
    const set = await shownSet(userId, prefs, shown, only);
    message = set ? await work({ ...set, userId, prefs, only }) : plan.setChanged;
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  refresh();
  return message;
}

/** Keeps the set among the earlier ones and passes over its dishes, for another set */
export const swapSet = async (shown: string[], conditions: string): Promise<string | null> =>
  withSet(shown, conditions, async ({ userId, prefs, taps, picked, meals, only }) => {
    const swapped = await swapWeek(prefs, taps, picked, new Date(), only);
    if (!swapped) return (await getMessages()).plan.noOther;
    await store(userId, pastSet(meals));
    await saveTaps(userId, { ...taps, swapped });
    return null;
  });

/** Puts an emoji on a message, or takes it off with null. Only a message that was sent to the user can have one */
export async function react(key: string, reaction: Reaction | null, conditions: string): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, plan } = await getMessages();
  const chosen = REACTIONS.find((one) => one === reaction) ?? null;
  try {
    if (!(await setReaction(userId, String(key), chosen))) {
      const picked = await getInOrders(userId, prefs, DEFAULT_LOCALE);
      const deadline = firstDeadline(picked, new Date());
      if ((deadline && key === deadlineKey(deadline)) || key === doneKey(picked)) await store(userId, { key, reaction: chosen });
      else {
        const { meals } = await planWeek(prefs, await getTaps(userId), picked, DEFAULT_LOCALE, new Date(), await conditionsOf(conditions));
        if (meals.length === 0 || key !== setKey(meals)) {
          refresh();
          return plan.setChanged;
        }
        await store(userId, { ...pastSet(meals), reaction: chosen });
      }
    }
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  refresh();
  return null;
}

/** Marks the messages as read, now that they are shown */
export async function readInbox(): Promise<void> {
  const { userId, prefs } = await requireUser({ create: true });
  if (await markRead(userId, prefs, await getInOrders(userId, prefs, DEFAULT_LOCALE))) refresh();
}

/** Puts the set in Orders on its days, if it is still the one that was shown */
export async function orderSet(shown: string[], conditions: string): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const { chat: m, plan } = await getMessages();
  try {
    const set = await shownSet(userId, prefs, shown, await conditionsOf(conditions));
    const failure = set && (await addPlaced(userId, prefs,
      set.meals.map(({ date, dishes }) => ({ date, offerIds: dishes.map((d) => d.id) }))));
    if (!set || failure) {
      refresh();
      return plan.setChanged;
    }
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  redirect("/orders");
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
  proposalId: string, groupId: string, date: DateString, offerIds: string[] | null,
): Promise<string | null> {
  const { userId, prefs } = await requireUser();
  const m = (await getMessages()).meal;
  const parsed = parseDate(date);
  const validIds = offerIds === null || (Array.isArray(offerIds) && offerIds.length <= 3 && offerIds.every(isId));
  if (!isId(proposalId) || !isId(groupId) || !parsed || !validIds) return m.failed;
  const message = await change(
    () => (offerIds ? replaceMeal(userId, prefs, proposalId, parsed, offerIds) : removeMeal(userId, proposalId, parsed)),
    m.failed,
  );
  return message ?? redirect(`/chat?plan=${groupId}`, RedirectType.replace);
}
