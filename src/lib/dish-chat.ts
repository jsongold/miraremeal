import type { Dish, DishFields } from "./dish-fields";
import * as words from "./i18n/shop-words";
import type { Allergen } from "./types";

// Reads what a shop writes in the chat. Nothing is changed here: the shop sees the result and confirms it.
// ponytail: fixed rules, one wish per line. Put a language model behind the same function when shops write in other ways.

export type ChatChange = { id: string; name: string } & (
  | { field: "price" | "dailyCount"; from: number | null; to: number }
  | { field: "status"; from: Dish["status"]; to: "published" | "stopped" });
export type ChatResult = {
  drafts: (Partial<DishFields> & { name: string })[];
  changes: ChatChange[];
  /** Several dishes fit, so the shop has to say which */
  unclear: { text: string; names: string[] }[];
  unread: string[];
};

export function readChat(text: string, dishes: Dish[]): ChatResult {
  const result: ChatResult = { drafts: [], changes: [], unclear: [], unread: [] };
  const lines = text.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1").split(/[\n。]/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const last = result.drafts.at(-1);
    if (words.INGREDIENTS.test(line) && last) {
      last.ingredients = line.replace(words.INGREDIENTS, "");
      continue;
    }
    const [raise, lower, price, count] = [words.RAISE, words.LOWER, words.PRICE, words.COUNT].map((w) => Number(w.exec(line)?.[1] ?? NaN)) as [number, number, number, number];
    const status = words.STOP.test(line) ? "stopped" as const : words.SELL.test(line) ? "published" as const : null;
    const marks = [words.PRICE, words.COUNT, words.STOP, words.SELL].map((w) => line.search(w)).filter((at) => at >= 0);
    if (marks.length === 0) { result.unread.push(line); continue; }
    const before = line.slice(0, Math.min(...marks)).replace(words.BEFORE_COUNT, "");
    const name = before.replace(words.AFTER_NAME, "").trim();
    const all = words.ALL.test(line);
    const exact = dishes.filter((d) => d.name === name);
    const found = all ? dishes.filter((d) => d.status !== "draft") : exact.length > 0 ? exact : name ? dishes.filter((d) => d.name.includes(name)) : [];
    const edits = all || status !== null || exact.length > 0 || raise >= 0 || lower >= 0 || words.CHANGE.test(line);
    if (!edits && name && price >= 0) {
      result.drafts.push({ name, price, ...(count >= 0 ? { dailyCount: count } : {}) });
      continue;
    }
    if (found.length === 0) { result.unread.push(line); continue; }
    if (!all && found.length > 1) { result.unclear.push({ text: line, names: found.map((d) => d.name) }); continue; }
    for (const { id, name: dishName, ...dish } of found) {
      const change = (field: "price" | "dailyCount", to: number) => {
        if (Number.isInteger(to) && dish[field] !== to) result.changes.push({ id, name: dishName, field, from: dish[field], to });
      };
      if (raise >= 0) change("price", (dish.price ?? 0) + raise);
      else if (lower >= 0) change("price", (dish.price ?? 0) - lower);
      else if (price >= 0) change("price", price);
      if (count >= 0) change("dailyCount", count);
      if (status && dish.status !== status) result.changes.push({ id, name: dishName, field: "status", from: dish.status, to: status });
    }
  }
  return result;
}

/** Allergens that the ingredients name. Never read from the name of the dish, and the shop always decides */
export function suggestAllergens(ingredients: string, allergens: Allergen[]): string[] {
  const text = ingredients.normalize("NFKC");
  return allergens.filter(({ id, name }) => [name, ...(words.CONTAINS[id] ?? [])].some((word) => text.includes(word))).map((a) => a.id);
}
