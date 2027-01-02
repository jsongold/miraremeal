import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { getChoices } from "@/app/load";
import { isId } from "@/lib/ids";
import { chatConditions, parseQuery, queryString } from "@/lib/search";

/** The chat only opens over another screen (see @sheet). Its address opens it over Search, also after a reload */
export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker and the preferences
  const params = await searchParams;
  const { ask, change, plan } = params;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());
  if (change !== undefined) redirect(change ? `/me?${new URLSearchParams({ change: String(change) })}` : "/me#preferences");

  const { search, budgets } = await getChoices();
  const to = new URLSearchParams(queryString(chatConditions(parseQuery(params, search, budgets))));
  to.set("chat", isId(plan) ? plan : "");
  redirect(`/search?${to}`);
}
