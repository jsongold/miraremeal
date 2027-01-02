import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { payListing } from "@/app/checkout/pay-actions";
import { PayButton } from "@/app/checkout/pay-button";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { getAddress } from "@/lib/addresses";
import { getUser, isDevLogin } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { gateway } from "@/lib/payments/gateway";
import { getPreferences, getTaps, listAllergens } from "@/lib/preferences";
import { listListings } from "@/lib/resale";
import { isResaleOn } from "@/lib/settings";
import styles from "../../checkout/checkout.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).checkout.title };
}

/** Review of one dish from resale */
export default async function ResaleItemPage({ params }: PageProps<"/resale/[listingId]">) {
  const [{ listingId }, user, locale, m] = await Promise.all([params, getUser(), getLocale(), getMessages()]);
  if (!user?.email) redirect("/login");
  if (!isId(listingId) || !(await isResaleOn())) notFound();
  const prefs = await getPreferences(user.id);
  // The allergens are always answered before paying, as in the order review
  if (!prefs || !(await getTaps(user.id)).allergensAnswered) redirect(allergensPath(`/resale/${listingId}`));
  const [[listing], address, allergens] = await Promise.all([
    listListings(user.id, prefs, locale, listingId), getAddress(user.id), listAllergens(locale),
  ]);
  const names = new Map(allergens.map(({ id, name }) => [id, name]));
  const needsAddress = listing?.method === "delivery" && !address;
  return (
    <>
      <header className={styles.top}><Link href="/resale" aria-label={m.checkout.back}><Icon name="back" /></Link><h1>{m.checkout.title}</h1></header>
      <main className={styles.page}>
        {!listing ? <p role="status">{m.resale.failures.gone}</p> : (
          <>
            <section className="card">
              <div className={styles.head}><h2>{m.checkout.seller(listing.providerName)}</h2><p className="muted">{m.checkout.receive(listing.method, m.orders.window(listing.start, listing.end))}</p></div>
              <ul className={styles.rows}>
                <li>
                  <MealImage src={listing.image} width={64} />
                  <div className={styles.text}>
                    <b>{listing.name}</b>
                    <div className="muted">
                      <p>{m.orders.eatAt(listing.date)}</p>
                      <p>{m.checkout.allergens(m.list(listing.allergens.map((id) => names.get(id) ?? id)))}</p>
                      <p>{m.orders.consumeBy(m.dateTime(listing.consumeBy))}</p>
                    </div>
                  </div>
                  <b>{m.yen(listing.price)}</b>
                </li>
              </ul>
            </section>
            {listing.method === "delivery" && (
              <section className="card">
                <div className={styles.head}><h2>{m.address.title}</h2><Link className="chip" href="/me/address">{address ? m.address.change : m.address.enter}</Link></div>
                {address ? <address className={styles.address}>{m.address.lines(address).map((line) => <span key={line}>{line}</span>)}</address>
                  : <p className={styles.address}>{m.address.missing}</p>}
              </section>
            )}
            <dl className={styles.totals}><div><dt>{m.checkout.total}</dt><dd>{m.yen(listing.price)}</dd></div></dl>
            <p className={styles.terms}><b>{m.checkout.noCancel}</b></p>
          </>
        )}
      </main>
      {listing && !needsAddress && (
        <footer className={styles.footer}>
          <PayButton action={payListing.bind(null, listing.id, listing.price)} label={m.checkout.pay(m.yen(listing.price))}
            isMock={gateway().isMock} canChoose={gateway().isMock && isDevLogin()} />
        </footer>
      )}
    </>
  );
}
