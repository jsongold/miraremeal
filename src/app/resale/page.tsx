import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { listListings } from "@/lib/resale";
import { isResaleOn } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import styles from "../checkout/checkout.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).resale.title };
}

/** Dishes that other people let go of, without those the person cannot eat */
export default async function ResalePage() {
  const [user, locale, m] = await Promise.all([getUser(), getLocale(), getMessages()]);
  if (!user?.email) redirect("/login");
  if (!(await isResaleOn())) notFound();
  const { prefs } = await getViewer();
  const listings = await listListings(user.id, prefs, locale);
  return (
    <>
      <header className={styles.top}><Link href="/orders?view=ordered" aria-label={m.checkout.back}><Icon name="back" /></Link><h1>{m.resale.title}</h1></header>
      <main className={styles.page}>
        <p>{listings.length > 0 ? m.resale.intro : m.resale.none}</p>
        {listings.length > 0 && (
          <ul className={`card ${styles.rows}`}>
            {listings.map((listing) => (
              <li key={listing.id}>
                <MealImage src={listing.image} width={64} />
                <div className={styles.text}>
                  <b>{listing.name}</b>
                  <div className="muted">
                    <p>{m.orders.from(listing.providerName, listing.method)}</p>
                    <p>{m.orders.window(listing.start, listing.end)}</p>
                    <p>{m.resale.closes(m.dateTime(listing.closesAt))}</p>
                  </div>
                  <Link href={`/resale/${listing.id}`}>{m.resale.buy}</Link>
                </div>
                <b>{m.yen(listing.price)}</b>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
