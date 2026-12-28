import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { getPreferences } from "@/lib/preferences";
import { loadPreferencesForm } from "./load-form";
import { PreferencesForm } from "./preferences-form";
import styles from "./preferences.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).preferences.pageTitle };
}

export default async function PreferencesPage() {
  const user = await getUser();
  const saved = user && (await getPreferences(user.id));
  if (!saved) redirect("/chat");
  const m = (await getMessages()).preferences;

  return (
    <main className={styles.page}>
      <LanguageSwitcher />
      <div>
        <h1>{m.title}</h1>
        <p className={styles.lead}>{m.lead}</p>
      </div>
      <PreferencesForm first={false} {...await loadPreferencesForm(saved)} />
    </main>
  );
}
