import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { ensureWeeklySuggestion, getChat } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences, listAllergens } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { getStrategies } from "@/lib/settings";
import styles from "./chat.module.css";
import { ChatScreen, OpenPanelButton } from "./chat-screen";
import { lastSearchedDraft, registeredDraft } from "./conditions";
import { Entry } from "./entry";
import { ChatHeader } from "./header";
import { Welcome } from "./welcome";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

export default async function ChatPage() {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) return <Welcome member={Boolean(user?.email)} />;

  const locale = await getLocale();
  const m = (await getMessages()).chat;
  const now = new Date();
  await ensureWeeklySuggestion(user.id, prefs, now);
  const [entries, allergens] = await Promise.all([getChat(user.id, locale), listAllergens(locale)]);
  const registered = registeredDraft(prefs);

  return (
    <ChatScreen
      header={<ChatHeader member={user.email !== null} />}
      newestId={entries.at(-1)?.id ?? null}
      registered={registered}
      searched={lastSearchedDraft(entries, registered)}
      excluded={allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name)}
    >
      {entries.map((entry) => <Entry key={entry.id} entry={entry} now={now} />)}
      {entries.length === 0 && (
        <div className={styles.entry}>
          <p>{m.empty}</p>
          <OpenPanelButton />
        </div>
      )}
    </ChatScreen>
  );
}
