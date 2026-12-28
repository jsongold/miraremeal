import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { LanguageSwitcher } from "@/components/language-switcher";
import { TabBar } from "@/components/tab-bar";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences, listAllergens, listAreas, listEfforts } from "@/lib/preferences";
import type { Preferences } from "@/lib/types";
import { logOut } from "./actions";
import styles from "./me.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).nav.me };
}

async function PreferenceRows({ prefs }: { prefs: Preferences }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const [areas, allergens, efforts] = await Promise.all([listAreas(locale), listAllergens(locale), listEfforts(locale)]);
  const m = messages.me;
  const names = (list: string[]) => messages.list(list) || m.none;
  const rows: [label: string, value: string | undefined][] = [
    [m.weekly, prefs.suggestionsEnabled ? m.weeklyOn : m.weeklyOff],
    [m.days, messages.days(prefs)],
    [m.budget, messages.yen(prefs.weeklyBudget)],
    [m.effort, efforts.find(({ id }) => id === prefs.maxEffort)?.name],
    [m.priorities, names(prefs.priorities.map((id) => messages.preferences.priorityNames[id]))],
    [m.allergens, names(allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name))],
    [m.goal, messages.goals[prefs.nutritionGoal]],
    [m.area, areas.find(({ id }) => id === prefs.areaId)?.name],
    [m.freshMethod, messages.preferences.methods[prefs.freshMethod]],
  ];
  return (
    <>
      <dl className={styles.rows}>
        {rows.map(([label, value]) => (
          <div key={label} className={styles.row}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <Link className={styles.row} href="/preferences"><b>{m.change}</b><Icon name="next" /></Link>
    </>
  );
}

export default async function MyPage() {
  const [user, messages] = await Promise.all([getUser(), getMessages()]);
  const prefs = user && (await getPreferences(user.id));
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
          <h2 id="preferences" className={styles.title}>{m.preferences}</h2>
          {prefs
            ? <PreferenceRows prefs={prefs} />
            : <Link className={styles.row} href="/chat"><span>{m.startInChat}</span><Icon name="next" /></Link>}
        </section>
      </main>
      <TabBar current="me" />
    </>
  );
}
