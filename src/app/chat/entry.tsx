import { ItemsCard } from "@/components/cards/items-card";
import { PlanCard } from "@/components/cards/plan-card";
import type { ChatEntry } from "@/lib/types";
import { dismiss } from "./actions";
import styles from "./chat.module.css";
import { OpenPanelButton } from "./chat-screen";

export function Entry({ entry, now }: { entry: ChatEntry; now: Date }) {
  return (
    <div className={styles.entry} data-role={entry.role}>
      {entry.body && (
        <p>
          {entry.role === "user" && <span className={styles.hidden}>あなた: </span>}
          {entry.body}
        </p>
      )}
      {entry.kind === "proposal" && <PlanCard plan={entry.plan} now={now} dismiss={dismiss} />}
      {entry.kind === "items" && <ItemsCard results={entry.results} />}
      {entry.kind === "guide" && <OpenPanelButton />}
    </div>
  );
}
