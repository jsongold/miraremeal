"use server";

import { redirect } from "next/navigation";
import { isId, parseSlot } from "@/app/chat/ids";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import type { MealSlot } from "@/lib/types";
import { getNewestId, replaceMeal, repricePlan } from "@/lib/proposals";

/** Makes a new version with the current prices and dishes and reviews that one. Returns a message to show only when it fails */
export async function reprice(proposalId: string): Promise<string | null> {
  const m = (await getMessages()).checkout;
  const user = await getUser();
  if (!isId(proposalId)) return m.stale;
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  let next: string | null;
  try {
    next = await repricePlan(user.id, proposalId);
  } catch (error) {
    console.error(error);
    return m.failed;
  }
  if (!next) return m.stale;
  redirect(`/checkout/${next}`);
}

/** Replaces a meal that cannot be ordered and reviews the new version. Returns a message to show only when it fails */
export async function replace(proposalId: string, slot: MealSlot, offerIds: string[]): Promise<string | null> {
  const messages = await getMessages();
  const m = messages.checkout;
  const user = await getUser();
  const parsed = parseSlot(`${slot?.date}-${slot?.mealTime}`);
  if (!isId(proposalId) || !parsed || !Array.isArray(offerIds) || offerIds.length > 3 || !offerIds.every(isId)) return m.stale;
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  let next: string | null;
  try {
    const prefs = await getPreferences(user.id);
    if (!prefs) return m.noPreferences;
    const failure = await replaceMeal(user.id, prefs, proposalId, parsed, offerIds);
    if (failure) return messages.cards.failures[failure];
    next = await getNewestId(user.id, proposalId);
  } catch (error) {
    console.error(error);
    return m.failed;
  }
  if (!next) return m.stale;
  redirect(`/checkout/${next}`);
}
