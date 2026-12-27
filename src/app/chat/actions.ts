"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { dismissProposal, searchByPanel, sendText } from "@/lib/chat";
import { getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import type { SearchConditions } from "@/lib/types";
import { parseConditions, TEXT_MAX } from "./conditions";

// どの操作も、失敗したときだけ、画面に出す文を返す。

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function requireMember() {
  const user = await getUser();
  if (!user) redirect("/login");
  const prefs = await getPreferences(user.id);
  if (!prefs) redirect("/preferences");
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

export async function search(input: SearchConditions): Promise<string | null> {
  const { userId, prefs } = await requireMember();
  const m = (await getMessages()).chat;
  const conditions = parseConditions(input);
  if (!conditions) return m.invalidConditions;
  return run(searchByPanel(userId, prefs, conditions), m.searchFailed);
}

export async function send(input: string): Promise<string | null> {
  const { userId } = await requireMember();
  const m = (await getMessages()).chat;
  const text = typeof input === "string" ? input.trim() : "";
  if (text.length < 1 || text.length > TEXT_MAX) return m.textLength(TEXT_MAX);
  return run(sendText(userId, text), m.sendFailed);
}

export async function dismiss(proposalId: string): Promise<string | null> {
  const { userId } = await requireMember();
  const m = (await getMessages()).chat;
  if (typeof proposalId !== "string" || !UUID.test(proposalId)) return m.cannotDismiss;
  return run(dismissProposal(userId, proposalId), m.dismissFailed);
}
