import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import { getMealEditor } from "@/lib/proposals";
import { isId, parseDate } from "../../ids";
import { MealEditor } from "./meal-editor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).meal.change };
}

/** Change what is in a meal */
export default async function MealPage({ params }: PageProps<"/chat/[proposalId]/[date]">) {
  const { proposalId, date: text } = await params;
  const date = parseDate(text);
  if (!date || !isId(proposalId)) notFound();
  const user = await getUser();
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) redirect("/chat");
  const editor = await getMealEditor(user.id, prefs, proposalId, date, await getLocale());
  // There is a newer version, or the proposal was skipped
  if (!editor) redirect("/chat");
  return <MealEditor {...editor} />;
}
