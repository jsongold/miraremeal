import { getMessages } from "@/lib/i18n/server";
import type { ItemResults } from "@/lib/types";
import styles from "./cards.module.css";
import { MealImage, MealName } from "./meal-row";

/** 1食ずつの検索結果 */
export async function ItemsCard({ results }: { results: ItemResults }) {
  const m = await getMessages();
  return (
    <section className="card" aria-label={m.cards.items}>
      <div className={styles.title}>
        <h2>{m.cards.items}</h2>
        <span className="muted">{m.cards.itemCount(results.offers.length)}</span>
      </div>
      <p className={`muted ${styles.conditions}`}>{m.cards.conditions(results.conditions)}</p>
      <ul className={styles.rows}>
        {results.offers.map((offer) => (
          <li key={offer.id} className={styles.itemRow}>
            <MealImage src={offer.image} width={72} />
            <MealName offer={offer}>
              <div>{m.date(offer.pickupDate)} {m.mealTimes[offer.mealTime]}</div>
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
