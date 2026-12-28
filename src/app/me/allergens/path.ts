/** The allergen picker. next is the address to go on to once the allergens are answered, such as an order review */
export const allergensPath = (next?: string) => `/me/allergens${next ? `?next=${encodeURIComponent(next)}` : ""}`;

/** next from the address, only if it stays in this app */
export function readNext(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const url = URL.parse(value, "http://app.invalid");
  return url?.origin === "http://app.invalid" ? url.pathname + url.search : null;
}
