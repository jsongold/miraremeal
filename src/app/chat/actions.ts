"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { searchByPanel, sendText } from "@/lib/chat";
import { getMessages } from "@/lib/i18n/server";
import { PRIORITIES } from "@/lib/options";
import { getPreferences } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import {
  dismissPlan, removeMeal, replaceMeal, type ReviseFailure, savePlan, tunePlan,
} from "@/lib/proposals";
import { getPanelSettings, getStrategies } from "@/lib/settings";
import type { MealSlot, PanelConditions, Priority } from "@/lib/types";
import { isId, parseSlot } from "./ids";
import { parseConditions, TEXT_MAX } from "./conditions";

// どの操作も、失敗したときだけ、画面に出す文を返す。

/** 好みを答えた人。会員登録の前でもよい */
async function requireUser() {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) redirect("/chat");
  return { userId: user.id, prefs };
}

async function run(work: Promise<void>, message: string): Promise<string | null> {
  try {
    await work;
  } catch (error) {
    console.error(error);
    return message;
  }
  refresh();
  return null;
}

export async function search(input: PanelConditions): Promise<string | null> {
  const { userId, prefs } = await requireUser();
  const m = (await getMessages()).chat;
  const conditions = parseConditions(input, await getPanelSettings());
  if (!conditions) return m.invalidConditions;
  return run(searchByPanel(userId, prefs, conditions), m.searchFailed);
}

export async function send(input: string): Promise<string | null> {
  const { userId } = await requireUser();
  const m = (await getMessages()).chat;
  const text = typeof input === "string" ? input.trim() : "";
  if (text.length < 1 || text.length > TEXT_MAX) return m.textLength(TEXT_MAX);
  return run(sendText(userId, text), m.sendFailed);
}

/** 提案を変える。変えられなかったら、その理由を返す */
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
  return change(() => tunePlan(userId, prefs, proposalId, by), m.changeFailed);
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

/** 1食を選んだ品に替えて、チャットの提案に戻る。offerIds が null なら、その食事を外す */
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
