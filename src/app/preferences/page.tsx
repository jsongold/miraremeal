import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getUser } from "@/lib/auth";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getPreferences, listAllergens, listAreas } from "@/lib/preferences";
import { PreferencesForm } from "./preferences-form";
import styles from "./preferences.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).preferences.pageTitle };
}

export default async function PreferencesPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const locale = await getLocale();
  const m = (await getMessages()).preferences;
  const [saved, areas, allergens] = await Promise.all([
    getPreferences(user.id),
    listAreas(locale),
    listAllergens(locale),
  ]);

  return (
    <main className={styles.page}>
      <LanguageSwitcher />
      <div>
        <h1>{m.title}</h1>
        <p className={styles.lead}>{m.lead}</p>
      </div>
      <PreferencesForm
        areas={areas}
        allergens={allergens}
        initial={saved ?? {
          areaId: areas[0]?.id ?? "",
          lunchDays: [0, 1, 2, 3, 4],
          dinnerDays: [],
          weeklyBudget: 4500,
          excludedAllergens: [],
          nutritionGoal: "balance",
          suggestionsEnabled: false,
        }}
      />
    </main>
  );
}
