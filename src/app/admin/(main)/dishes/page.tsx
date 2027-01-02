import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { MealImage } from "@/components/cards/meal-row";
import { missingOf } from "@/lib/dish-fields";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../../shop.module.css";
import { Chat } from "../chat";
import { AddDish, StatusButton } from "./dish-buttons";

const t = shopText.dishes;
export const metadata: Metadata = { title: t.title };
const FILTERS = ["all", "published", "draft", "stopped"] as const;

export default async function DishesPage({ searchParams }: PageProps<"/admin/dishes">) {
  const [all, params] = await Promise.all([read("GET /shop/dishes"), searchParams]);
  const filter = FILTERS.find((f) => f === params.show) ?? "all";
  const word = typeof params.q === "string" ? params.q.trim() : "";
  const shown = all.filter((d) => (filter === "all" || d.status === filter) && d.name.includes(word));
  return (
    <div className={styles.withChat}>
      <aside><Chat /></aside>
      <main className={styles.page}>
        <header className={styles.head}>
          <h1>{t.title}</h1>
          <AddDish />
        </header>
        <div className={styles.tools}>
          <nav className={styles.tabs} aria-label={t.title}>
            {FILTERS.map((f) => (
              <Link key={f} href={`/admin/dishes?${new URLSearchParams({ show: f, ...(word && { q: word }) })}`} aria-current={f === filter ? "page" : undefined}>
                {t.filters[f]}<small>{f === "all" ? all.length : all.filter((d) => d.status === f).length}</small>
              </Link>
            ))}
          </nav>
          <form className={styles.search} role="search">
            <input type="hidden" name="show" value={filter} />
            <input name="q" defaultValue={word} aria-label={t.search} placeholder={t.search} /><button>{t.find}</button>
          </form>
        </div>
        <ul className={styles.rows}>
          {shown.map((dish) => {
            const missing = missingOf(dish);
            return (
              <li key={dish.id}>
                <Link href={`/admin/dishes/${dish.id}`} aria-label={t.details(dish.name)}>
                  <MealImage src={dish.image} width={64} />
                  <span>
                    <b>{dish.name}</b>
                    <small>{[dish.price !== null && shopText.yen(dish.price), dish.dailyCount !== null && t.perDay(dish.dailyCount)].filter(Boolean).join("・")}</small>
                    {dish.status !== "published" && missing.length > 0 && <small>{t.missing(missing.map((f) => shopText.fields[f]).join("、"))}</small>}
                  </span>
                </Link>
                <span className={styles.status} data-status={dish.status}>{t.status[dish.status]}</span>
                {(dish.status === "published" || missing.length === 0) && <StatusButton id={dish.id} name={dish.name} selling={dish.status === "published"} />}
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && <p className="muted">{t.none}</p>}
      </main>
    </div>
  );
}
