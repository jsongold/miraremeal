import "server-only";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import type { Right, RightItem } from "./order-views";
import type { DateString } from "./types";

type StoredItem = Omit<RightItem, "pickupStart" | "pickupEnd" | "consumeBy"> & {
  nameTranslations?: Partial<Record<Locale, string>>;
  pickupStart: string;
  pickupEnd: string;
  consumeBy: string;
};
type Row = Omit<Right, "item"> & { item: StoredItem };

/** The user's own rights, for days to eat from `from` until the day before `until` */
export async function getRights(
  userId: string, from: DateString, until: DateString | null, locale: Locale,
): Promise<Right[]> {
  const rows = await db()<Row[]>`
    select r.id, r.offer_id, r.eat_date::text as date, r.status, r.item, o.number,
      r.status = 'valid' and p.resale_allowed and f.pickup_start - make_interval(hours => p.resale_close_hours) > now() as can_resell
    from rights r left join orders o on o.id = r.order_id
      join offers f on f.id = r.offer_id join menus m on m.id = f.menu_id join providers p on p.id = m.provider_id
    where r.user_id = ${userId} and r.status <> 'pending' and eat_date >= ${from}::date
      and (${until}::date is null or eat_date < ${until}::date)
    order by eat_date, meal_time = 'dinner', r.created_at, r.id`;
  return rows.map(({ item: { nameTranslations, pickupStart, pickupEnd, consumeBy, ...item }, ...right }) => ({
    ...right,
    item: {
      ...item,
      name: nameTranslations?.[locale] ?? item.name,
      pickupStart: new Date(pickupStart), pickupEnd: new Date(pickupEnd), consumeBy: new Date(consumeBy),
    },
  }));
}
