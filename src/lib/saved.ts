import "server-only";
import { addDays, jstDate } from "./dates";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { findOffers } from "./offers";
import { getSearchSettings } from "./settings";
import type { Offer, Preferences } from "./types";

// Dishes picked without a day. Prices and stock are not reserved.

/** offer is the earliest one that can be ordered now, or null */
export type SavedItem = { menuId: string; name: string; image: string | null; price: number; offer: Offer | null };

/** One entry for each serving */
export async function getSavedItems(
  userId: string, prefs: Preferences, locale: Locale, now = new Date(),
): Promise<SavedItem[]> {
  const rows = await db()<Omit<SavedItem, "offer">[]>`
    select m.id as menu_id, coalesce(m.name_translations ->> ${locale}::text, m.name) as name, m.image, m.price
    from saved_items s join menus m on m.id = s.menu_id, generate_series(1, s.quantity)
    where s.user_id = ${userId} order by s.created_at desc, m.id`;
  if (rows.length === 0) return [];
  const today = jstDate(now);
  const { days } = await getSearchSettings();
  const offers = await findOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: prefs.freshMethod },
    today, addDays(today, days + 1), now, locale);
  return rows.map((row) => ({ ...row, offer: offers.find((o) => o.menuId === row.menuId) ?? null }));
}
