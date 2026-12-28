import type { ChatEntry, Effort, ItemsHint, Shortage } from "../types";
import type { Messages } from "./messages";

/** Writes the text of a chat entry in the chosen language. Text the user wrote is returned as is */
export function entryText(entry: ChatEntry, m: Messages, efforts: Record<Effort, string>): string {
  const excluded = "excluded" in entry && entry.excluded.length > 0 ? [m.talk.excluded(entry.excluded)] : [];
  const shortage = (s: Shortage) =>
    [...m.talk.shortage(s), ...(s.loosenings ?? []).map((l) => m.talk.loosening(l, efforts, "meal"))];
  const hint = (h: ItemsHint) =>
    h.type === "effort" || h.type === "method" ? m.talk.loosening(h, efforts, "item") : m.talk.itemsHint(h);
  const sentences = (() => {
    switch (entry.kind) {
      case "text":
        return [entry.body];
      case "request":
        return [m.talk.request(entry.conditions, efforts)];
      case "guide":
        return [m.talk.guide];
      case "proposal": {
        const { weekStart, conditions } = entry.plan;
        const { meals, count } = entry.picked;
        return [
          m.talk.plan(weekStart, meals, count, conditions.budget),
          ...excluded,
          ...(entry.shortage ? shortage(entry.shortage) : []),
        ];
      }
      case "items":
        return [m.talk.items(entry.results.weekStart, entry.count), ...excluded];
      case "no-result":
        return [
          m.talk.noResult,
          ...excluded,
          ...("type" in entry.hint ? [hint(entry.hint)] : shortage(entry.hint)),
        ];
    }
  })();
  return sentences.join(m.sentenceGap);
}
