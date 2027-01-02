import type { Metadata } from "next";
import { read } from "@/api/page";
import { shopText } from "@/lib/i18n/shop-ja";
import { logOut } from "../../actions";
import styles from "../../shop.module.css";
import { Inquiries } from "./inquiries";
import { DetailsForm } from "./details-form";

export const metadata: Metadata = { title: shopText.settings.title };

export default async function SettingsPage() {
  const { details, inquiries } = await read("GET /shop/details");
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>{shopText.settings.title}</h1>
        <form action={logOut}><button>{shopText.settings.logOut}</button></form>
      </header>
      <DetailsForm details={details} />
      <Inquiries inquiries={inquiries} />
    </main>
  );
}
