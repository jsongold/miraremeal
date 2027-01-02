import type { Metadata } from "next";
import { getChoices, getMe } from "@/app/load";
import { BackButton } from "@/components/back-button";
import { getMessages } from "@/lib/i18n/server";
import styles from "../me.module.css";
import { AllergenPicker } from "./allergen-picker";
import { readNext } from "./path";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).me.leaveOut };
}

/** The full page, when opened directly. From inside the app it slides up in a sheet instead */
export default async function AllergensPage({ searchParams }: PageProps<"/me/allergens">) {
  const [{ prefs, allergensAnswered }, { allergens }, { next }] = await Promise.all([getMe(), getChoices(), searchParams]);
  return (
    <main className={styles.page}>
      <BackButton fallback="/me" />
      <AllergenPicker allergens={allergens} excluded={prefs.excludedAllergens} answered={allergensAnswered} next={readNext(next)} />
    </main>
  );
}
