import { getLocale, getMessages } from "@/lib/i18n/server";
import { getEffortNames } from "@/lib/preferences";
import type { ItemResults, Offer } from "@/lib/types";
import styles from "./cards.module.css";
import { MealImage, MealName } from "./meal-row";

/** 1品ずつの検索結果 */
export async function ItemsCard({ results }: { results: ItemResults }) {
  const m = await getMessages();
  const efforts = await getEffortNames(await getLocale());
  const receiving = (o: Offer) =>
    o.method === "pickup" ? m.cards.pickupAt(o.pickupDate, o.mealTime) : m.cards.deliveredAt(m.dateTime(o.pickupStart));
  return (
    <section className="card" aria-label={m.cards.items}>
      <div className={styles.title}>
        <h2>{m.cards.items}</h2>
        <span className="muted">{m.cards.itemCount(results.offers.length)}</span>
      </div>
      <p className={`muted ${styles.conditions}`}>{m.cards.conditions(results.conditions, efforts)}</p>
      <ul className={styles.rows}>
        {results.offers.map((offer) => (
          <li key={offer.id} className={styles.itemRow}>
            <MealImage src={offer.image} width={72} />
            <MealName offer={offer}>
              <div>
                {offer.level === 4 ? m.cards.fresh
                  : m.meal.optionWork(offer.homeMinutes, offer.needsCooking, m.meal.storages[offer.storageId])}
              </div>
              <div>{receiving(offer)}</div>
            </MealName>
            <button type="button" className={styles.price} disabled
              aria-label={m.cards.reserve(offer.name, m.yen(offer.price))}>
              {m.yen(offer.price)}
            </button>
          </li>
        ))}
      </ul>
      {results.offers.length > 0 && (
        <div className={styles.footer}><p className="muted">{m.cards.confirmLater}</p></div>
      )}
    </section>
  );
}
