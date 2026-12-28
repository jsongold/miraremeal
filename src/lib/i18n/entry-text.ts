import type { ChatEntry } from "../types";
import type { Messages } from "./messages";

/** チャットの1件の文章を、選んだ言語で作る。利用者が書いた文章は、そのまま返す */
export function entryText(entry: ChatEntry, m: Messages): string {
  const excluded = "excluded" in entry && entry.excluded.length > 0 ? [m.talk.excluded(entry.excluded)] : [];
  const sentences = (() => {
    switch (entry.kind) {
      case "text":
        return [entry.body];
      case "request":
        return [m.talk.request(entry.conditions)];
      case "guide":
        return [m.talk.guide];
      case "proposal": {
        const { weekStart, conditions } = entry.plan;
        const { meals, count } = entry.picked;
        return [
          m.talk.plan(weekStart, meals, count, conditions.budget),
          ...excluded,
          ...(entry.shortage ? m.talk.shortage(entry.shortage) : []),
        ];
      }
      case "items":
        return [m.talk.items(entry.results.weekStart, entry.count), ...excluded];
      case "no-result":
        return [
          m.talk.noResult,
          ...excluded,
          ...("type" in entry.hint ? [m.talk.itemsHint(entry.hint)] : m.talk.shortage(entry.hint)),
        ];
    }
  })();
  return sentences.join(m.sentenceGap);
}
