import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { ensureWeeklySuggestion, getChat } from "@/lib/chat";
import { getPreferences, listAllergens } from "@/lib/preferences";
import styles from "./chat.module.css";
import { ChatScreen, OpenPanelButton } from "./chat-screen";
import { lastSearchedDraft, registeredDraft } from "./conditions";
import { Entry } from "./entry";

export const metadata: Metadata = { title: "チャット" };

export default async function ChatPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const prefs = await getPreferences(user.id);
  if (!prefs) redirect("/preferences");

  const now = new Date();
  await ensureWeeklySuggestion(user.id, prefs, now);
  const [entries, allergens] = await Promise.all([getChat(user.id, now), listAllergens()]);
  const registered = registeredDraft(prefs);

  return (
    <ChatScreen
      newestId={entries.at(-1)?.id ?? null}
      registered={registered}
      searched={lastSearchedDraft(entries, registered)}
      excluded={allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name)}
    >
      {entries.map((entry) => <Entry key={entry.id} entry={entry} now={now} />)}
      {entries.length === 0 && (
        <div className={styles.entry}>
          <p>操作パネルで食べる日や予算を選ぶと、食事をさがせます。</p>
          <OpenPanelButton />
        </div>
      )}
    </ChatScreen>
  );
}
