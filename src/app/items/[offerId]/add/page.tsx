import type { Metadata } from "next";
import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPlacements } from "@/lib/proposals";
import { getViewer } from "@/lib/viewer";
import styles from "../../items.module.css";
import { loadItem } from "../load-item";

type Props = PageProps<"/items/[offerId]/add">;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).item.add };
}

/** Choose the meal to put the item in, then go on to edit that meal */
export default async function AddPage({ params }: Props) {
  const item = await loadItem((await params).offerId);
  const [{ userId, prefs, answered }, locale, messages] = await Promise.all([getViewer(), getLocale(), getMessages()]);
  const m = messages.item;
  const placements = userId ? await getPlacements(userId, prefs, item.menuId, locale) : [];
  return (
    <main className={styles.page}>
      <BackButton fallback={`/items/${item.id}`} />
      <div className={styles.adding}>
        <MealImage src={item.image} width={72} />
        <div><b>{item.name}</b><p>{messages.yen(item.price)}</p></div>
      </div>
      <h1>{m.chooseMeal}</h1>
      {placements.length > 0 ? <p className="muted">{m.chooseNote}</p> : (
        <>
          <p>{answered ? m.noPlan : m.noPreferences}</p>
          <Link className="button" href="/chat">{m.openChat}</Link>
        </>
      )}
      {placements.map(({ plan, meals }) => (
        <section key={plan.proposalId} className="card">
          <h2 className={styles.plan}>
            {m.weekOf(plan.weekStart)}{plan.saved && <span className="muted">{m.saved}</span>}
          </h2>
          {meals.map(({ meal, offerId, problem }) => {
            const slot = `${meal.date}-${meal.mealTime}`;
            const text = (
              <span>
                <b>{messages.meal.title(meal.date, meal.mealTime)}</b>
                <span className="muted">{m.now(meal.dishes.map((d) => d.name))}</span>
                {problem && <span className="error">{messages.cards.failures[problem]}</span>}
              </span>
            );
            return problem ? <div key={slot} className={styles.meal}>{text}</div> : (
              <Link key={slot} className={styles.meal} href={`/chat/${plan.proposalId}/${slot}?dish=${offerId}`}>
                {text}<Icon name="next" />
              </Link>
            );
          })}
        </section>
      ))}
    </main>
  );
}
