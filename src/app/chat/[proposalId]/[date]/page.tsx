import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { read } from "@/api/page";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { MealEditor } from "./meal-editor";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).meal.change };
}

/** Change what is in a meal */
export default async function MealPage({ params }: PageProps<"/chat/[proposalId]/[date]">) {
  const { proposalId, date } = await params;
  const editor = await read("GET /plans/:id/meals/:date", { params: { id: proposalId, date }, query: { locale: await getLocale() } });
  // There is a newer version, or the proposal was skipped
  if (!editor) redirect("/chat");
  return <MealEditor {...editor} />;
}
