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
    select id, offer_id, eat_date::text as date, meal_time, status, item from rights
    where user_id = ${userId} and eat_date >= ${from}::date
      and (${until}::date is null or eat_date < ${until}::date)
    order by eat_date, meal_time = 'dinner', created_at, id`;
  return rows.map(({ item: { nameTranslations, pickupStart, pickupEnd, consumeBy, ...item }, ...right }) => ({
    ...right,
    item: {
      ...item,
      name: nameTranslations?.[locale] ?? item.name,
      pickupStart: new Date(pickupStart), pickupEnd: new Date(pickupEnd), consumeBy: new Date(consumeBy),
    },
  }));
}
