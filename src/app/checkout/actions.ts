"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId, parseSlot } from "@/app/chat/ids";
import { getUser } from "@/lib/auth";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import type { MealSlot, Preferences } from "@/lib/types";
import { repriceDraft } from "@/lib/order-draft";
import { getCurrentPlan, replaceMeal, repricePlan, type ReviseFailure } from "@/lib/proposals";

// Every change makes a new version, and the review at the same address shows the newest one.
// Each action returns a message to show only when it fails.

/** Makes a new version with the current prices and dishes and reviews that one */
export async function reprice(proposalId: string): Promise<string | null> {
  const m = (await getMessages()).checkout;
  return change(proposalId, async (userId) => {
    const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
    // In the order, dishes that are gone go back to those without a day
    if (plan?.conditions.draft) return (await repriceDraft(userId)) && m.stale;
    return (await repricePlan(userId, proposalId)) ? null : m.stale;
  });
}

/** Replaces a meal that cannot be ordered */
export async function replace(proposalId: string, slot: MealSlot, offerIds: string[]): Promise<string | null> {
  const parsed = readSlot(slot);
  const valid = parsed && Array.isArray(offerIds) && offerIds.length <= 3 && offerIds.every(isId);
  return change(proposalId, async (userId, prefs) => (valid ? replaceMeal(userId, prefs, proposalId, parsed, offerIds) : "stale"));
}

const readSlot = (slot: MealSlot) => parseSlot(`${slot?.date}-${slot?.mealTime}`);

async function change(
  proposalId: string, work: (userId: string, prefs: Preferences) => Promise<string | null>,
): Promise<string | null> {
  const messages = await getMessages();
  const m = messages.checkout;
  const user = await getUser();
  if (!isId(proposalId)) return m.stale;
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  let failure: string | null;
  try {
    const prefs = await getPreferences(user.id);
    if (!prefs) return m.noPreferences;
    failure = await work(user.id, prefs);
  } catch (error) {
    console.error(error);
    return m.failed;
  }
  if (failure) return failure in messages.cards.failures ? messages.cards.failures[failure as ReviseFailure] : failure;
  refresh();
  return null;
}
