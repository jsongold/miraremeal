import Link from "next/link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getMessages } from "@/lib/i18n/server";
import styles from "./chat.module.css";

/** Chat の見出し。会員登録の前の人には、ログインへの入口を出す */
export async function ChatHeader({ member }: { member: boolean }) {
  const m = (await getMessages()).chat;
  return (
    <header className={styles.header}>
      <h1>{m.title}</h1>
      <div className={styles.headerActions}>
        <LanguageSwitcher />
        {!member && <Link className="chip" href="/login">{m.login}</Link>}
      </div>
    </header>
  );
}
