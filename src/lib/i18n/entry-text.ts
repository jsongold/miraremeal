import type { CartProblem, ChatEntry, Effort, ItemsHint, Shortage } from "../types";
import type { Messages } from "./messages";

const problemText = (problem: CartProblem, m: Messages): string =>
  problem in m.talk.cartProblems
    ? m.talk.cartProblems[problem as keyof Messages["talk"]["cartProblems"]]
    : m.cards.failures[problem as keyof Messages["cards"]["failures"]];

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
        return [entry.week ? m.talk.weeks[entry.week] : m.talk.request(entry.conditions, efforts)];
      case "tune":
        return [m.cards.tunings[entry.by]];
      case "cart":
        return [m.talk.cart(entry.name)];
      case "not-tuned":
        return [m.meal.noBetter];
      case "not-placed":
        return [m.talk.notPlaced(entry.name), problemText(entry.problem, m)];
      case "guide":
        return [m.talk.guide];
      case "proposal": {
        const { weekStart, conditions } = entry.plan;
        const { meals, count } = entry.picked;
        const { change, placed, leftOut } = entry;
        return [
          ...(placed ? [m.talk.placed(placed.name, placed.date, placed.mealTime)] : []),
          ...(change ? [m.talk.updated(change)] : placed ? [] : [m.talk.plan(weekStart, meals, count, conditions.budget)]),
          ...(leftOut.length > 0 ? [m.talk.leftOut(leftOut)] : []),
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
