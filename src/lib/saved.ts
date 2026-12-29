import "server-only";
import { addDays, jstDate } from "./dates";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { findOffers } from "./offers";
import { getSearchSettings } from "./settings";
import type { Offer, Preferences } from "./types";

// Liked dishes, in saved_items. A like stays until the person takes it back. Its quantity column is no longer used.

/** Returns false for a dish that is not on sale */
export async function setLike(userId: string, menuId: string, liked: boolean): Promise<boolean> {
  if (!liked) {
    await db()`delete from saved_items where user_id = ${userId} and menu_id = ${menuId}`;
    return true;
  }
  await db()`
    insert into saved_items (user_id, menu_id)
    select ${userId}, id from menus where id = ${menuId} and status = 'published'
    on conflict do nothing`;
  return (await getLikes(userId)).includes(menuId);
}

/** Menu IDs, oldest like first */
export async function getLikes(userId: string): Promise<string[]> {
  const rows = await db()<{ menuId: string }[]>`
    select menu_id from saved_items where user_id = ${userId} order by created_at, menu_id`;
  return rows.map((row) => row.menuId);
}

/** offer is the earliest one that can be ordered now, or null */
export type LikedItem = { menuId: string; name: string; image: string | null; price: number; role: Offer["role"]; offer: Offer | null };

export async function getLikedItems(
  userId: string, prefs: Preferences, locale: Locale, now = new Date(),
): Promise<LikedItem[]> {
  const rows = await db()<Omit<LikedItem, "offer">[]>`
    select m.id as menu_id, coalesce(m.name_translations ->> ${locale}::text, m.name) as name, m.image, m.price, m.role
    from saved_items s join menus m on m.id = s.menu_id
    where s.user_id = ${userId} order by s.created_at, m.id`;
  if (rows.length === 0) return [];
  const today = jstDate(now);
  const { days } = await getSearchSettings();
  const offers = await findOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: prefs.freshMethod },
    today, addDays(today, days + 1), now, locale);
  return rows.map((row) => ({ ...row, offer: offers.find((o) => o.menuId === row.menuId) ?? null }));
}
