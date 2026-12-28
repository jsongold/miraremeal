import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { ensureWeeklySuggestion, getChat } from "@/lib/chat";
import { jstDate, mondayOf } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { getSavedMenuIds } from "@/lib/saved";
import { getPanelSettings, getStrategies } from "@/lib/settings";
import styles from "./chat.module.css";
import { ChatScreen, OpenPanelButton } from "./chat-screen";
import { lastSearchedDraft, registeredDraft } from "./conditions";
import { Entry } from "./entry";
import { FirstChat } from "./first-chat";
import { loadPreferenceChoices } from "./load-choices";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const prefs = user && (await getPreferences(user.id));
  if (!prefs) return <FirstChat {...await loadPreferenceChoices()} />;

  const locale = await getLocale();
  const { chat: m, first } = await getMessages();
  const now = new Date();
  await ensureWeeklySuggestion(user.id, prefs, now);
  const [entries, { choices }, settings, { change }, savedMenus] = await Promise.all([
    getChat(user.id, locale), loadPreferenceChoices(), getPanelSettings(), searchParams, getSavedMenuIds(user.id),
  ]);
  const registered = registeredDraft(prefs, settings);
  const thisWeek = mondayOf(jstDate(now));
  const current = entries.findLast((e) =>
    e.kind === "proposal" && e.plan.status === "proposed" && e.plan.weekStart >= thisWeek);

  return (
    <ChatScreen
      currentId={current?.kind === "proposal" ? current.plan.proposalId : null}
      newestId={entries.at(-1)?.id ?? null}
      registered={registered}
      searched={lastSearchedDraft(entries, registered, settings)}
      settings={settings}
      prefs={prefs}
      choices={choices}
      change={typeof change === "string" ? change : null}
    >
      {entries.map((entry, i) => {
        // A search result always comes right after its request
        const before = entries[i - 1];
        const searched = before?.kind === "request" ? before.conditions : undefined;
        return <Entry key={entry.id} entry={entry} now={now} searched={searched} savedMenus={savedMenus} />;
      })}
      {entries.length === 0 && (
        <div className={styles.greeting}>
          <h2>{first.greeting}</h2>
          <p>{m.empty}</p>
          <OpenPanelButton />
        </div>
      )}
    </ChatScreen>
  );
}
