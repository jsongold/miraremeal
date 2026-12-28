"use server";

import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getUser, startGuest } from "@/lib/auth";
import { addToCart, dropExcluded, searchByPanel, searchWeek, sendText, tuneSuggestion, weeklyConditions } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import { PRIORITIES, QUICK_WEEKS } from "@/lib/options";
import { getPreferences, listAllergens, listAreas, listEfforts, savePreferences } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import {
  dismissPlan, removeMeal, replaceMeal, type ReviseFailure, savePlan,
} from "@/lib/proposals";
import { getPanelSettings, getPreferenceSettings, getStrategies } from "@/lib/settings";
import type { MealSlot, PanelConditions, Preferences, Priority, QuickWeek } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { isId, parseSlot } from "./ids";
import { parseConditions, TEXT_MAX } from "./conditions";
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
    getPreferenceSettings(), listAreas(DEFAULT_LOCALE), listAllergens(DEFAULT_LOCALE), listEfforts(DEFAULT_LOCALE),
  ]);
  const ids = <T,>(list: { id: T }[]) => list.map(({ id }) => id);
  return parsePreferences(input ?? {}, { budgets, areaIds: ids(areas), allergenIds: ids(allergens), efforts: ids(efforts) });
}

/** Changes some preferences. Existing proposals stay the same, unless the suggestion has an allergen that is now excluded */
export async function changePreferences(change: Partial<Preferences>): Promise<string | null> {
  const { userId, prefs: saved } = await requireUser({ create: true });
  const m = (await getMessages()).preferences;
  const prefs = await readPreferences({ ...saved, ...change });
  if (typeof prefs === "string") return m[prefs];
  return run((async () => {
    await savePreferences(userId, prefs);
    if (change.excludedAllergens) await dropExcluded(userId, prefs);
  })(), m.failed);
}

export async function search(input: PanelConditions): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const m = (await getMessages()).chat;
  const conditions = parseConditions(input, await getPanelSettings());
  if (!conditions) return m.invalidConditions;
  return run(searchByPanel(userId, prefs, conditions), m.searchFailed);
}

/** Stores the week shown before anything was stored, and opens its review */
export async function reviewPreview(): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const failed = (await getMessages()).chat.changeFailed;
  let proposalId: string | null;
  try {
    proposalId = await searchByPanel(userId, prefs, weeklyConditions(prefs));
  } catch (error) {
    console.error(error);
    return failed;
  }
  return proposalId ? redirect(`/checkout/${proposalId}`) : failed;
}

/** One tap for a kind of week */
export async function quickSearch(week: QuickWeek): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const m = (await getMessages()).chat;
  if (!QUICK_WEEKS.includes(week)) return m.invalidConditions;
  return run(searchWeek(userId, prefs, week), m.searchFailed);
}

/** Puts an item in the current suggestion and shows the result in Chat. inChat keeps the sheet out of the history */
export async function putInCart(inChat: boolean, offerId: string): Promise<string | null> {
  const { userId, prefs } = await requireUser({ create: true });
  const failed = (await getMessages()).chat.changeFailed;
  try {
    if (!isId(offerId) || !(await addToCart(userId, prefs, offerId))) return failed;
  } catch (error) {
    console.error(error);
    return failed;
  }
  redirect("/chat", inChat ? RedirectType.replace : RedirectType.push);
}

export async function send(input: string): Promise<string | null> {
  const { userId } = await requireUser({ create: true });
  const m = (await getMessages()).chat;
  const text = typeof input === "string" ? input.trim() : "";
  if (text.length < 1 || text.length > TEXT_MAX) return m.textLength(TEXT_MAX);
  return run(sendText(userId, text), m.sendFailed);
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

export async function dismiss(proposalId: string): Promise<string | null> {
  const { userId } = await requireUser();
  const m = (await getMessages()).chat;
  if (!isId(proposalId)) return m.cannotDismiss;
  return change(() => dismissPlan(userId, proposalId), m.dismissFailed);
}

export async function tune(proposalId: string, by: Priority): Promise<string | null> {
  const { userId, prefs } = await requireUser();
  const m = (await getMessages()).chat;
  if (!isId(proposalId) || !PRIORITIES.includes(by)) return m.changeFailed;
  return change(() => tuneSuggestion(userId, prefs, proposalId, by), m.changeFailed);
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

/** Replaces a meal with the chosen dishes and returns to the proposal in the chat. Removes the meal if offerIds is null */
export async function changeMeal(
  proposalId: string, groupId: string, slot: MealSlot, offerIds: string[] | null,
): Promise<string | null> {
  const { userId, prefs } = await requireUser();
  const m = (await getMessages()).meal;
  const parsed = parseSlot(`${slot?.date}-${slot?.mealTime}`);
  const validIds = offerIds === null || (Array.isArray(offerIds) && offerIds.length <= 3 && offerIds.every(isId));
  if (!isId(proposalId) || !isId(groupId) || !parsed || !validIds) return m.failed;
  const message = await change(
    () => (offerIds
      ? replaceMeal(userId, prefs, proposalId, parsed, offerIds)
      : removeMeal(userId, proposalId, parsed)),
    m.failed,
  );
  return message ?? redirect(`/chat#${groupId}`);
}
