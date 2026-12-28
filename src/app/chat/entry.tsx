import { ItemsCard } from "@/components/cards/items-card";
import { PlanCard } from "@/components/cards/plan-card";
import { entryText } from "@/lib/i18n/entry-text";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getEffortNames } from "@/lib/preferences";
import type { ChatEntry, PanelConditions } from "@/lib/types";
import { saveItem } from "@/app/items/actions";
import { dismiss, putInCart, save, tune } from "./actions";
import styles from "./chat.module.css";
import { OpenPanelButton } from "./chat-screen";
import { SearchLink } from "./search-link";

export async function Entry({ entry, now, searched, savedMenus }: {
  entry: ChatEntry;
  now: Date;
  /** The panel conditions that led to this result */
  searched?: PanelConditions;
  savedMenus: Set<string>;
}) {
  const m = await getMessages();
  return (
    <div className={styles.entry} data-role={entry.role}>
      <p>
        {entry.role === "user" && <span className={styles.hidden}>{m.chat.you}: </span>}
        {entryText(entry, m, await getEffortNames(await getLocale()))}
      </p>
      {entry.kind === "proposal" && entry.latest && <PlanCard plan={entry.plan} now={now} actions={{ dismiss, save, tune }} />}
      {entry.kind === "items" && <ItemsCard results={entry.results} saved={savedMenus} save={saveItem} toCart={putInCart.bind(null, true)} />}
      {entry.kind === "guide" && <OpenPanelButton />}
      {searched && <OpenPanelButton conditions={searched} />}
      {searched && <SearchLink conditions={searched} />}
    </div>
  );
}
