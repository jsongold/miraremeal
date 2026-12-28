import type { Metadata } from "next";
import { PlanCard } from "@/components/cards/plan-card";
import { ensureWeeklySuggestion, getChat, previewWeek } from "@/lib/chat";
import { jstDate, mondayOf } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getSavedMenuIds } from "@/lib/saved";
import { getPanelSettings } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { reviewPreview } from "./actions";
import styles from "./chat.module.css";
import { ChatScreen, OpenPanelButton } from "./chat-screen";
import { lastSearchedDraft, registeredDraft } from "./conditions";
import { Entry } from "./entry";
import { loadPreferenceChoices } from "./load-choices";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  const { userId, prefs, answered } = await getViewer();

  const locale = await getLocale();
  const messages = await getMessages();
  const m = messages.chat;
  const now = new Date();
  if (userId && answered) await ensureWeeklySuggestion(userId, prefs, now);
  const [entries, { choices }, settings, { change }, savedMenus] = await Promise.all([
    userId ? getChat(userId, locale) : [], loadPreferenceChoices(), getPanelSettings(), searchParams, userId ? getSavedMenuIds(userId) : new Set<string>(),
  ]);
  const registered = registeredDraft(prefs, settings);
  // Until something is stored, show a week from the current settings. Opening Chat does not store it
  const preview = entries.length === 0 ? await previewWeek(prefs, locale, now) : null;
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
      {preview && (
        <div className={styles.entry}>
          <p>{answered ? m.fromPreferences : m.fromDefaults}</p>
          <PlanCard plan={preview} now={now} review={reviewPreview} />
        </div>
      )}
      {entries.length === 0 && !preview && (
        <div className={styles.greeting}>
          <h2>{m.nothing}</h2>
          <p>{m.empty}</p>
          <OpenPanelButton />
        </div>
      )}
    </ChatScreen>
  );
}
