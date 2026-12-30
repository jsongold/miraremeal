import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { queryString } from "@/lib/search";
import { isId } from "./ids";
import { readConditions } from "./read-conditions";

/** The chat only opens over another screen (see @sheet). Its address opens it over Search, also after a reload */
export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker and the preferences
  const params = await searchParams;
  const { ask, change, plan } = params;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());
  if (change !== undefined) redirect(change ? `/me?${new URLSearchParams({ change: String(change) })}` : "/me#preferences");

  const to = new URLSearchParams(queryString(await readConditions(params)));
  to.set("chat", isId(plan) ? plan : "");
  redirect(`/search?${to}`);
}
