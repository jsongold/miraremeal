import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Tape } from "@/components/tape";
import { getUser } from "@/lib/auth";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "はじめる" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return (
    <main className={styles.page}>
      <div className={styles.plate}>
        <Image className={styles.meal} src="/meals/sake.svg" alt="" width={360} height={260} priority />
        <div className={styles.tape}><Tape>1週間分をまとめて予約</Tape></div>
      </div>
      <div className={styles.body}>
        <h1 className={styles.title}>MiraReMeal</h1>
        <p className={styles.lead}>好みを一度教えると、近くのお店の食事から毎週の献立を組みます。</p>
        <LoginForm />
        <p className="muted">登録済みの方も、同じボタンからログインできます。</p>
        <p className={`muted ${styles.devNote}`}>開発用の仮ログインです。メールは届きません。</p>
      </div>
    </main>
  );
}
