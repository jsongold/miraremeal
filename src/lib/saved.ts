import "server-only";
import { addDays, jstDate } from "./dates";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { findOffers } from "./offers";
import { getSearchSettings } from "./settings";
import type { Offer, Preferences } from "./types";

// Saved items. Prices and stock are not reserved.

/** Saves or unsaves. An item that no shop offers cannot be saved and returns false */
export async function saveItem(userId: string, menuId: string, saved: boolean): Promise<boolean> {
  const sql = db();
  if (!saved) {
    await sql`delete from saved_items where user_id = ${userId} and menu_id = ${menuId}`;
    return true;
  }
  await sql`
    insert into saved_items (user_id, menu_id)
    select ${userId}, id from menus where id = ${menuId} and status = 'published'
    on conflict do nothing`;
  return (await getSavedMenuIds(userId)).has(menuId);
}

export async function getSavedMenuIds(userId: string): Promise<Set<string>> {
  const rows = await db()<{ menuId: string }[]>`select menu_id from saved_items where user_id = ${userId}`;
  return new Set(rows.map((row) => row.menuId));
}

/** offer is the earliest one that can be ordered now, or null */
export type SavedItem = { menuId: string; name: string; image: string | null; price: number; offer: Offer | null };

export async function getSavedItems(
  userId: string, prefs: Preferences, locale: Locale, now = new Date(),
): Promise<SavedItem[]> {
  const rows = await db()<Omit<SavedItem, "offer">[]>`
    select m.id as menu_id, coalesce(m.name_translations ->> ${locale}::text, m.name) as name, m.image, m.price
    from saved_items s join menus m on m.id = s.menu_id
    where s.user_id = ${userId} order by s.created_at desc, m.id`;
  if (rows.length === 0) return [];
  const today = jstDate(now);
  const { days } = await getSearchSettings();
  const offers = await findOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: prefs.freshMethod },
    today, addDays(today, days + 1), now, locale);
  return rows.map((row) => ({ ...row, offer: offers.find((o) => o.menuId === row.menuId) ?? null }));
}
