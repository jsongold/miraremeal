import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import { getMealEditor } from "@/lib/proposals";
import { isId, parseSlot } from "../../ids";
import { MealEditor } from "./meal-editor";

type Props = {
  params: Promise<{ proposalId: string; slot: string }>;
  searchParams: Promise<{ dish?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slot = parseSlot((await params).slot);
  return { title: slot ? (await getMessages()).meal.title(slot.date, slot.mealTime) : undefined };
}

/** Change what is in a meal */
export default async function MealPage({ params, searchParams }: Props) {
  const { proposalId, slot: slotText } = await params;
  const slot = parseSlot(slotText);
  if (!slot || !isId(proposalId)) notFound();
  const user = await getUser();
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) redirect("/chat");
  const editor = await getMealEditor(user.id, prefs, proposalId, slot, await getLocale());
  // There is a newer version, or the proposal was skipped
  if (!editor) redirect("/chat");
  const { dish } = await searchParams;
  return <MealEditor {...editor} adding={editor.offers.find((o) => o.id === dish)} />;
}
