"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId, parseDate } from "@/app/chat/ids";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import {
  addPlaced, type DraftFailure, fillWeek, moveDay, placeDish, setWeek, takeOff, undo,
} from "@/lib/order-draft";
import { getCurrentPlan, savePlan } from "@/lib/proposals";
import type { DateString, Preferences } from "@/lib/types";
import { getViewer } from "@/lib/viewer";

// Every action returns a message to show only when there is something to say.

async function change(
  valid: boolean, work: (userId: string, prefs: Preferences) => Promise<DraftFailure | null | void>,
): Promise<string | null> {
  const m = (await getMessages()).orders;
  const { userId, prefs } = await getViewer();
  if (!userId) redirect("/orders");
  if (!valid) return m.failures.stale;
  try {
    const failure = await work(userId, prefs);
    if (failure) return m.failures[failure];
  } catch (error) {
    console.error(error);
    return m.changeFailed;
  }
  refresh();
  return null;
}

export async function place(menuId: string, to: DateString): Promise<string | null> {
  return change(isId(menuId) && parseDate(to) !== null, (userId, prefs) => placeDish(userId, prefs, menuId, to));
}

export async function moveTo(from: DateString, to: DateString): Promise<string | null> {
  return change(parseDate(from) !== null && parseDate(to) !== null, (userId, prefs) => moveDay(userId, prefs, from, to));
}

/** Empties a day, or takes one of a dish from it */
export async function remove(from: DateString, menuId: string | null): Promise<string | null> {
  return change(parseDate(from) !== null && (menuId === null || isId(menuId)), (userId) => takeOff(userId, from, menuId ?? undefined));
}

export async function fillRest(): Promise<string | null> {
  return change(true, (userId, prefs) => fillWeek(userId, prefs));
}

export async function takeBack(): Promise<string | null> {
  return change(true, (userId, prefs) => undo(userId, prefs));
}

export async function changeWeek(weekStart: DateString): Promise<string | null> {
  return change(parseDate(weekStart) !== null, (userId, prefs) => setWeek(userId, prefs, weekStart));
}

/** Puts the meals of a saved plan in the order. The plan is then no longer saved, because its dishes are in one place */
export async function usePlan(proposalId: string): Promise<string | null> {
  return change(isId(proposalId), async (userId, prefs) => {
    const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
    if (!plan) return "stale";
    const failure = await addPlaced(userId, prefs, plan.meals.map(({ date, dishes }) =>
      ({ date, offerIds: dishes.map((dish) => dish.id) })));
    if (!failure) await savePlan(userId, proposalId, false);
    return failure;
  });
}

export async function dropPlan(proposalId: string): Promise<string | null> {
  return change(isId(proposalId), async (userId) => {
    await savePlan(userId, proposalId, false);
  });
}
