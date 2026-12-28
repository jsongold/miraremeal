import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { LanguageSwitcher } from "@/components/language-switcher";
import { TabBar } from "@/components/tab-bar";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { logOut } from "./actions";
import styles from "./me.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).nav.me };
}

export default async function MyPage() {
  const [user, messages] = await Promise.all([getUser(), getMessages()]);
  const m = messages.me;
  return (
    <>
      <main className={styles.page}>
        <h1>{messages.nav.me}</h1>
        <section className="card" aria-labelledby="account">
          <h2 id="account" className={styles.title}>{m.account}</h2>
          {user?.email ? (
            <>
              <div className={styles.row}><span className={styles.email}>{user.email}</span></div>
              <form action={logOut}><button className={styles.row}>{m.logOut}</button></form>
            </>
          ) : (
            <div className={styles.login}>
              <p className="muted">{m.guest}</p>
              <Link className="button" href="/login">{m.login}</Link>
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="language">
          <div className={styles.row}>
            <h2 id="language">{messages.app.language}</h2>
            <LanguageSwitcher />
          </div>
        </section>
        <section className="card" aria-labelledby="preferences">
          <Link className={styles.row} href="/chat?change"><h2 id="preferences">{m.preferences}</h2><Icon name="next" /></Link>
        </section>
      </main>
      <TabBar current="me" />
    </>
  );
}
