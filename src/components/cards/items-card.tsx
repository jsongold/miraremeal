import { dateWithDay, MEAL_TIME_NAMES } from "@/lib/dates";
import { yen } from "@/lib/labels";
import type { ItemResults } from "@/lib/types";
import styles from "./cards.module.css";
import { conditionsText } from "./format";
import { MealImage, MealName } from "./meal-row";

/** 1食ずつの検索結果 */
export function ItemsCard({ results }: { results: ItemResults }) {
  return (
    <section className="card" aria-label="見つかった商品">
      <div className={styles.title}>
        <h2>見つかった商品</h2>
        <span className="muted">{results.offers.length}件</span>
      </div>
      <p className={`muted ${styles.conditions}`}>{conditionsText(results.conditions)}</p>
      <ul className={styles.rows}>
        {results.offers.map((offer) => (
          <li key={offer.id} className={styles.itemRow}>
            <MealImage src={offer.image} width={72} />
            <MealName offer={offer}>
              <div>{dateWithDay(offer.pickupDate)} {MEAL_TIME_NAMES[offer.mealTime]}</div>
            </MealName>
            <button type="button" className={styles.price} disabled aria-label={`${offer.name}を${yen(offer.price)}で予約`}>
              {yen(offer.price)}
            </button>
          </li>
        ))}
      </ul>
      {results.offers.length > 0 && (
        <div className={styles.footer}><p className="muted">購入の確認は、次に作ります。</p></div>
      )}
    </section>
  );
}
