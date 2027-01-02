import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { getChoices, getExcludedNames, getMe, getStatus } from "@/app/load";
import { Icon } from "@/components/icon";
import { LanguageSwitcher } from "@/components/language-switcher";
import { HomeBar } from "@/components/home-bar";
import { TopBar } from "@/components/top-bar";
import { getMessages } from "@/lib/i18n/server";
import { operatorText } from "@/lib/i18n/operator-ja";
import { shopText } from "@/lib/i18n/shop-ja";
import { LogOutButton } from "./log-out-button";
import styles from "./me.module.css";
import { PreferenceForm } from "./preference-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).nav.me };
}

export default async function MyPage() {
  const [{ email, prefs, runsShop, isOperator, support }, { dishes, unread }, choices, excluded, messages] = await Promise.all([
    getMe(), getStatus(), getChoices(), getExcludedNames(), getMessages(),
  ]);
  const address = email && (await read("GET /address"));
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
          {email ? (
            <>
              <div className={styles.row}><span className={styles.email}>{email}</span></div>
              {runsShop && <Link className={styles.row} href="/admin">{shopText.title}<Icon name="next" /></Link>}
              {isOperator && <Link className={styles.row} href="/operator">{operatorText.title}<Icon name="next" /></Link>}
              <LogOutButton className={styles.row} />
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
        {email && (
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
      <HomeBar current="me" inOrder={dishes} unread={unread} floating />
    </>
  );
}
