import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { HomeBar } from "@/components/home-bar";
import { getInOrders, NOTHING_PICKED } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getViewer } from "@/lib/viewer";
import { Chat } from "./chat";
import styles from "./chat.module.css";
import { isId } from "./ids";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

/** The chat when its address is opened directly. From the other screens it opens over them (see @sheet) */
export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker and the preferences
  const params = await searchParams;
  const { ask, change } = params;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());
  if (change !== undefined) redirect(change ? `/me?${new URLSearchParams({ change: String(change) })}` : "/me#preferences");

  const [{ userId, prefs }, locale, m] = await Promise.all([getViewer(), getLocale(), getMessages()]);
  const { placed } = userId ? await getInOrders(userId, prefs, locale) : NOTHING_PICKED;
  return (
    <>
      <main className={styles.main}>
        <h1 className={styles.hidden}>{m.chat.title}</h1>
        <Chat params={params} />
      </main>
      <HomeBar current="chat" inOrder={placed.length} />
    </>
  );
}
