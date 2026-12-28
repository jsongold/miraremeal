import type { Metadata } from "next";
import { BackButton } from "@/components/back-button";
import { getMessages } from "@/lib/i18n/server";
import styles from "../me.module.css";
import { AllergenPicker } from "./allergen-picker";
import { loadAllergens } from "./load";
import { readNext } from "./path";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).me.leaveOut };
}

/** The full page, when opened directly. From inside the app it slides up in a sheet instead */
export default async function AllergensPage({ searchParams }: PageProps<"/me/allergens">) {
  const [loaded, { next }] = await Promise.all([loadAllergens(), searchParams]);
  return (
    <main className={styles.page}>
      <BackButton fallback="/me" />
      <AllergenPicker {...loaded} next={readNext(next)} />
    </main>
  );
}
