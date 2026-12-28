import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import { getMealEditor } from "@/lib/proposals";
import { isId, parseSlot } from "../../ids";
import { MealEditor } from "./meal-editor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).meal.change };
}

/** Change what is in a meal */
export default async function MealPage({ params }: PageProps<"/chat/[proposalId]/[slot]">) {
  const { proposalId, slot: slotText } = await params;
  const slot = parseSlot(slotText);
  if (!slot || !isId(proposalId)) notFound();
  const user = await getUser();
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) redirect("/chat");
  const editor = await getMealEditor(user.id, prefs, proposalId, slot, await getLocale());
  // There is a newer version, or the proposal was skipped
  if (!editor) redirect("/chat");
  return <MealEditor {...editor} />;
}
