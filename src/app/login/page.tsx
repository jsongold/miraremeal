import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getUser, isDevLogin } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

const MEALS = ["saba", "ebi", "soboro", "bibimbap", "sake", "tofu", "butashabu", "kurozu"];
// Five rows of three trays, enough to cover the area behind the sheet on tall screens
const TABLE = [...MEALS, ...MEALS].slice(0, 15);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).login.pageTitle };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getUser()) redirect("/");
  const m = (await getMessages()).login;
  return (
    <main className={styles.page}>
      <div className={styles.table}>
        <div className={styles.trays}>
          {TABLE.map((meal, i) => (
            <Image key={i} src={`/meals/${meal}.svg`} alt="" width={250} height={181} loading="eager" />
          ))}
        </div>
      </div>
      <div className={styles.sheet}>
        <div className={styles.header}>
          <p className={styles.brand}>MiraReMeal</p>
          <LanguageSwitcher />
        </div>
        <h1 className={styles.title}>{m.headline}</h1>
        <LoginForm linkFailed={(await searchParams).error === "link"} />
        <p className="muted">{m.returning}</p>
        {isDevLogin() && <p className="muted">{m.devNote}</p>}
      </div>
    </main>
  );
}
