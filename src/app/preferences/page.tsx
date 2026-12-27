import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getPreferences, listAllergens, listAreas } from "@/lib/preferences";
import { PreferencesForm } from "./preferences-form";
import styles from "./preferences.module.css";

export const metadata: Metadata = { title: "好み" };

export default async function PreferencesPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const [saved, areas, allergens] = await Promise.all([
    getPreferences(user.id),
    listAreas(),
    listAllergens(),
  ]);

  return (
    <main className={styles.page}>
      <div>
        <h1>好みを教えてください</h1>
        <p className={styles.lead}>あとからいつでも変えられます。</p>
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
