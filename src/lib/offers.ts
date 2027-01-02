import "server-only";
import { addDays } from "./dates";
import { db } from "./db";
import type { Place } from "./distance";
import type { Locale } from "./i18n/locales";
import type { DateString, LevelOption, Offer, Preferences, SearchConditions } from "./types";

const offerColumns = (locale: Locale) => db()`
  id, menu_id, level, role, method, home_minutes, needs_cooking, storage_id, remaining,
  (select coalesce(array(select jsonb_array_elements_text(m.cooking_steps_translations -> ${locale}::text)), '{}')
    from menus m where m.id = menu_id) as translated_steps,
  (select m.cooking_steps from menus m where m.id = menu_id) as cooking_steps,
  case when method = 'delivery' then coalesce((select f.fee from shipping_fees f
    where f.provider_id = offer_details.provider_id and f.area_id = offer_details.area_id), 0) else 0
  end as shipping_fee,
  (select m.cuisine from menus m where m.id = menu_id) as cuisine,
  coalesce(name_translations ->> ${locale}::text, name) as name, kind, price, image, kcal, protein, fat, carbs, salt,
  allergens, allergens_known, provider_id, provider_name, pickup_date::text as pickup_date,
  pickup_start, pickup_end, consume_by, order_deadline`;

type OfferRow = Offer & { translatedSteps: string[] };
const toOffer = ({ translatedSteps, ...offer }: OfferRow): Offer => ({
  ...offer, cookingSteps: translatedSteps.length > 0 ? translatedSteps : offer.cookingSteps,
});

/** Finds offers by ID, including those past their deadline */
export async function getOffers(ids: string[], locale: Locale): Promise<Offer[]> {
  const rows = await db()<OfferRow[]>`
    select ${offerColumns(locale)} from offer_details where id = any(${ids}::uuid[])
    order by pickup_start, id`;
  return rows.map(toOffer);
}

/** Where the shops of an area are, by shop ID. Shops without a known place are left out */
export async function getShopPlaces(areaId: string): Promise<Map<string, Place>> {
  const rows = await db()<(Place & { id: string })[]>`
    select id, latitude, longitude from providers where area_id = ${areaId} and latitude is not null`;
  return new Map(rows.map(({ id, ...place }) => [id, place]));
}

/** Offers that belong to another area and cannot be received */
export async function findOutOfArea(ids: string[], areaId: string): Promise<Set<string>> {
  const rows = await db()<{ id: string }[]>`
    select id from offer_details o where id = any(${ids}::uuid[]) and (area_id <> ${areaId}
      or (method = 'delivery' and not exists (select from shipping_fees f
        where f.provider_id = o.provider_id and f.area_id = ${areaId})))`;
  return new Set(rows.map((row) => row.id));
}

/**
 * Offers that can be received from `from` until the day before `until`, and ordered now.
 * A chosen type raises the effort limit to the work that type needs.
 * Excluded allergens (an empty list on the dish means not registered, not free of them), the receiving condition, effort limit, deadlines, stock and delivery areas are always enforced here, whatever the settings.
 */
export async function findOffers(
  prefs: Pick<Preferences, "areaId" | "excludedAllergens" | "receive">,
  conditions: Pick<SearchConditions, "maxEffort" | "taste">,
  from: DateString, until: DateString, now: Date, locale: Locale,
): Promise<Offer[]> {
  const rows = await db()<OfferRow[]>`
    select ${offerColumns(locale)} from offer_details
    where area_id = ${prefs.areaId}
      and effort in (select id from efforts
        where rank <= greatest((select rank from efforts where id = ${conditions.maxEffort}),
          (select max(e.rank) from levels l join efforts e on e.id = l.effort
            where l.id = any(${conditions.taste?.levels ?? []}::smallint[]))))
      and (${prefs.receive.length === 0} or method = any(${prefs.receive}::text[]))
      and (method = 'pickup' or exists (select from shipping_fees f
        where f.provider_id = offer_details.provider_id and f.area_id = offer_details.area_id))
      and pickup_date >= ${from}::date and pickup_date < ${until}::date
      and order_deadline > ${now}
      and remaining > 0
      and not allergens && ${prefs.excludedAllergens}::text[]
      and (${prefs.excludedAllergens.length === 0} or allergens_known)
    order by pickup_start, id`;
  const offers = rows.map(toOffer);
  // A fresh meal is needed once a day: for pickup if it can be, which has no fee, and then the earliest that can still be ordered
  const freshKey = (o: Offer) => `${o.menuId} ${o.pickupDate}`;
  const fresh = new Map<string, Offer>();
  for (const offer of offers.filter((o) => o.level === 4)) {
    const kept = fresh.get(freshKey(offer));
    if (!kept || (kept.method === "delivery" && offer.method === "pickup")) fresh.set(freshKey(offer), offer);
  }
  return offers.filter((o) => o.level < 4 || fresh.get(freshKey(o)) === o);
}

/** Offers for meals in the week starting on Monday, including those delivered the week before */
export const findWeekOffers = (
  prefs: Pick<Preferences, "areaId" | "excludedAllergens" | "receive">,
  conditions: Pick<SearchConditions, "maxEffort" | "taste">,
  weekStart: DateString, now: Date, locale: Locale,
) => findOffers(prefs, conditions, addDays(weekStart, -7), addDays(weekStart, 7), now, locale);

export async function listLevels(locale: Locale): Promise<LevelOption[]> {
  return db()<LevelOption[]>`
    select id, effort, coalesce(name_translations ->> ${locale}::text, name) as name,
      coalesce(description_translations ->> ${locale}::text, description) as description
    from levels order by id`;
}

/** Details shown only on the item page */
export type OfferDetails = Offer & {
  allergenNames: string[];
  ingredients: string;
  nutritionBasis: "measured" | "estimated";
  dateType: "use_by" | "best_before";
  levelName: string;
  providerAddress: string;
};

/** One item, or null if the shop no longer offers it */
export async function getOfferDetails(id: string, locale: Locale): Promise<OfferDetails | null> {
  const [[offer], [more]] = await Promise.all([
    getOffers([id], locale),
    db()<Omit<OfferDetails, keyof Offer>[]>`
      select array(select coalesce(a.name_translations ->> ${locale}::text, a.name) from allergens a
          where a.id = any(o.allergens) order by a.sort) as allergen_names,
        o.ingredients, o.nutrition_basis, o.date_type, o.provider_address,
        coalesce(l.name_translations ->> ${locale}::text, l.name) as level_name
      from offer_details o join levels l on l.id = o.level where o.id = ${id}`,
  ]);
  return offer && more ? { ...offer, ...more } : null;
}
