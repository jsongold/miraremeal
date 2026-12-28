import { getLocale, getMessages } from "@/lib/i18n/server";
import { getEffortNames } from "@/lib/preferences";
import type { ItemResults } from "@/lib/types";
import { CartButton, type SaveAction, SaveButton } from "./action-button";
import styles from "./cards.module.css";
import { MealImage, MealName } from "./meal-row";

/** Search results for single items. Pass save to let people save them */
export async function ItemsCard({ results, saved, save, toCart }: {
  results: ItemResults;
  saved: Set<string>;
  save?: SaveAction;
  toCart: (offerId: string) => Promise<string | null>;
}) {
  const m = await getMessages();
  const efforts = await getEffortNames(await getLocale());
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
            <MealName offer={offer} href={`/items/${offer.id}`}>
              <div>
                {m.item.work(offer)}
              </div>
              <div>{m.item.receiving(offer)}</div>
            </MealName>
            <div className={styles.itemActions}>
              <CartButton offerId={offer.id} action={toCart} className={styles.price}
                label={m.cards.toCart(offer.name, m.yen(offer.price))}>
                {m.yen(offer.price)}
              </CartButton>
              {save && <SaveButton small id={offer.menuId} name={offer.name} saved={saved.has(offer.menuId)} action={save} />}
            </div>
          </li>
        ))}
      </ul>
      {results.offers.length > 0 && (
        <div className={styles.footer}><p className="muted">{m.cards.itemsLater}</p></div>
      )}
    </section>
  );
}
