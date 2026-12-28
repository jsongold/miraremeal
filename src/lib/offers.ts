import "server-only";
import { addDays } from "./dates";
import { db } from "./db";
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
  allergens, provider_id, provider_name, pickup_date::text as pickup_date, meal_time,
  pickup_start, pickup_end, consume_by, order_deadline`;

type OfferRow = Offer & { translatedSteps: string[] };
const toOffer = ({ translatedSteps, ...offer }: OfferRow): Offer => ({
  ...offer, cookingSteps: translatedSteps.length > 0 ? translatedSteps : offer.cookingSteps,
});

/** 番号で探す。期限を過ぎた品も返す */
export async function getOffers(ids: string[], locale: Locale): Promise<Offer[]> {
  const rows = await db()<OfferRow[]>`
    select ${offerColumns(locale)} from offer_details where id = any(${ids}::uuid[])
    order by pickup_start, id`;
  return rows.map(toOffer);
}

/** 受取エリアが違い、受け取れない品 */
export async function findOutOfArea(ids: string[], areaId: string): Promise<Set<string>> {
  const rows = await db()<{ id: string }[]>`
    select id from offer_details o where id = any(${ids}::uuid[]) and (area_id <> ${areaId}
      or (method = 'delivery' and not exists (select from shipping_fees f
        where f.provider_id = o.provider_id and f.area_id = ${areaId})))`;
  return new Set(rows.map((row) => row.id));
}

/**
 * from から until の前日までに受け取れて、今注文できる品。
 * 除くアレルゲン、手間の上限、期限、在庫、配送できる地域は、どの設定でもここで必ず守る。
 */
export async function findOffers(
  prefs: Pick<Preferences, "areaId" | "excludedAllergens">,
  conditions: Pick<SearchConditions, "maxEffort" | "method" | "freshMethod">,
  from: DateString, until: DateString, now: Date, locale: Locale,
): Promise<Offer[]> {
  const rows = await db()<OfferRow[]>`
    select ${offerColumns(locale)} from offer_details
    where area_id = ${prefs.areaId}
      and effort in (select id from efforts
        where rank <= (select rank from efforts where id = ${conditions.maxEffort}))
      and case ${conditions.method}::text
        when 'any' then true
        when 'registered' then level < 4 or method = ${conditions.freshMethod}
        else method = ${conditions.method} end
      and (method = 'pickup' or exists (select from shipping_fees f
        where f.provider_id = offer_details.provider_id and f.area_id = offer_details.area_id))
      and pickup_date >= ${from}::date and pickup_date < ${until}::date
      and order_deadline > ${now}
      and remaining > 0
      and not allergens && ${prefs.excludedAllergens}::text[]
    order by pickup_start, id`;
  const offers = rows.map(toOffer);
  // できたては店でも配送でも受け取れるとき、登録した受け取り方だけを残す
  const freshKey = (o: Offer) => `${o.menuId} ${o.pickupDate} ${o.mealTime}`;
  const registered = new Set(
    offers.filter((o) => o.level === 4 && o.method === conditions.freshMethod).map(freshKey),
  );
  return offers.filter((o) => o.level < 4 || o.method === conditions.freshMethod || !registered.has(freshKey(o)));
}

/** その週（月曜始まり）の食事に使える品。前の週に届く分も含む */
export const findWeekOffers = (
  prefs: Pick<Preferences, "areaId" | "excludedAllergens">,
  conditions: Pick<SearchConditions, "maxEffort" | "method" | "freshMethod">,
  weekStart: DateString, now: Date, locale: Locale,
) => findOffers(prefs, conditions, addDays(weekStart, -7), addDays(weekStart, 7), now, locale);

export async function listLevels(locale: Locale): Promise<LevelOption[]> {
  return db()<LevelOption[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name,
      coalesce(description_translations ->> ${locale}::text, description) as description
    from levels order by id`;
}

/** 商品の画面にだけ出す情報 */
export type OfferDetails = Offer & {
  allergenNames: string[];
  ingredients: string;
  nutritionBasis: "measured" | "estimated";
  dateType: "use_by" | "best_before";
  levelName: string;
  providerAddress: string;
};

/** 商品1つ。お店が提供をやめていれば null */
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
