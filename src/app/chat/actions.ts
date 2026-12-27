"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { dismissProposal, searchByPanel, sendText } from "@/lib/chat";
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
  const conditions = parseConditions(input);
  if (!conditions) return "この条件ではさがせません。操作パネルで選び直してください。";
  return run(searchByPanel(userId, prefs, conditions), "さがせませんでした。もう一度試してください。");
}

export async function send(input: string): Promise<string | null> {
  const { userId } = await requireMember();
  const text = typeof input === "string" ? input.trim() : "";
  if (text.length < 1 || text.length > TEXT_MAX) return `1〜${TEXT_MAX}文字で書いてください。`;
  return run(sendText(userId, text), "送れませんでした。もう一度試してください。");
}

export async function dismiss(proposalId: string): Promise<string | null> {
  const { userId } = await requireMember();
  if (typeof proposalId !== "string" || !UUID.test(proposalId)) return "この提案は見送れません。";
  return run(dismissProposal(userId, proposalId), "見送れませんでした。もう一度試してください。");
}
