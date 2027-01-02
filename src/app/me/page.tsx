import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { LanguageSwitcher } from "@/components/language-switcher";
import { HomeBar } from "@/components/home-bar";
import { TopBar } from "@/components/top-bar";
import { getAddress } from "@/lib/addresses";
import { getUser } from "@/lib/auth";
import { getInOrders, NOTHING_PICKED } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { countUnread } from "@/lib/inbox";
import { getSupport } from "@/lib/settings";
import { operatorText } from "@/lib/i18n/operator-ja";
import { isOperator } from "@/lib/operator";
import { shopText } from "@/lib/i18n/shop-ja";
import { getShopOf } from "@/lib/shop";
import { getViewer } from "@/lib/viewer";
import { logOut } from "./actions";
import { loadExcludedNames } from "./allergens/load";
import { loadPreferenceChoices } from "./load-choices";
import styles from "./me.module.css";
import { PreferenceForm } from "./preference-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).nav.me };
}

export default async function MyPage() {
  const [user, messages, support, excluded, { userId, prefs }, locale, choices] = await Promise.all([
    getUser(), getMessages(), getSupport(), loadExcludedNames(), getViewer(), getLocale(), loadPreferenceChoices(),
  ]);
  const picked = userId ? await getInOrders(userId, prefs, locale) : NOTHING_PICKED;
  const unread = userId ? await countUnread(userId, prefs, picked) : 0;
  const address = user && (await getAddress(user.id));
  const runsShop = user?.email ? (await getShopOf(user.id)) !== null : false;
  const operates = user?.email ? await isOperator(user.id) : false;
  const m = messages.me;
  return (
    <>
      <TopBar><h1>{messages.nav.me}</h1></TopBar>
      <main className={`${styles.page} ${styles.withBar}`}>
        <nav className={styles.places} aria-label={messages.nav.label}>
          {([["/orders", "bag", messages.nav.orders], ["/orders?view=ordered", "check", messages.orders.views.ordered],
            ["/orders?view=calendar", "calendar", messages.orders.views.calendar]] as const).map(([href, icon, name]) => (
            <Link key={href} href={href}><Icon name={icon} size={26} />{name}</Link>
          ))}
        </nav>
        <section className="card" aria-labelledby="account">
          <h2 id="account" className={styles.title}>{m.account}</h2>
          {user?.email ? (
            <>
              <div className={styles.row}><span className={styles.email}>{user.email}</span></div>
              {runsShop && <Link className={styles.row} href="/shop">{shopText.title}<Icon name="next" /></Link>}
              {operates && <Link className={styles.row} href="/operator">{operatorText.title}<Icon name="next" /></Link>}
              <form action={logOut}><button className={styles.row}>{m.logOut}</button></form>
            </>
          ) : (
            <div className={styles.login}>
              <p className="muted">{m.guest}</p>
              <Link className="button" href="/login">{m.login}</Link>
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="preferences">
          <h2 id="preferences" className={styles.title}>{m.preferences}</h2>
          <PreferenceForm prefs={prefs} excluded={excluded} choices={choices} />
        </section>
        {user?.email && (
          <section className="card" aria-labelledby="address">
            <h2 id="address" className={styles.title}>{messages.address.title}</h2>
            <Link className={styles.row} href="/me/address">
              <span className={styles.email}>{address ? messages.address.lines(address)[1] : messages.address.enter}</span>
              <Icon name="next" />
            </Link>
          </section>
        )}
        <section className="card" aria-labelledby="language">
          <div className={styles.row}>
            <h2 id="language">{messages.app.language}</h2>
            <LanguageSwitcher />
          </div>
        </section>
        {support && (
          <section className="card" aria-labelledby="support">
            <h2 id="support" className={styles.title}>{m.support}</h2>
            <a className={styles.row} href={`mailto:${support.email}`}>
              <span className={styles.email}>{support.email}</span><Icon name="next" />
            </a>
          </section>
        )}
      </main>
      <HomeBar current="me" inOrder={picked.placed.length} unread={unread} floating />
    </>
  );
}
