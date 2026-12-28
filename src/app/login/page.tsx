import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Tape } from "@/components/tape";
import { getUser, isDevLogin } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).login.pageTitle };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if ((await getUser())?.email) redirect("/");
  const m = (await getMessages()).login;
  return (
    <main className={styles.page}>
      <div className={styles.plate}>
        <div className={styles.languages}><LanguageSwitcher /></div>
        <Image className={styles.meal} src="/meals/sake.svg" alt="" width={360} height={260} priority />
        <div className={styles.tape}><Tape>{m.tape}</Tape></div>
      </div>
      <div className={styles.body}>
        <h1 className={styles.title}>MiraReMeal</h1>
        <p className={styles.lead}>{m.lead}</p>
        <LoginForm linkFailed={(await searchParams).error === "link"} />
        <p className="muted">{m.returning}</p>
        {isDevLogin() && <p className={`muted ${styles.devNote}`}>{m.devNote}</p>}
      </div>
    </main>
  );
}
