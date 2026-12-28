import { TabBar } from "@/components/tab-bar";
import { loadPreferencesForm } from "@/app/preferences/load-form";
import { PreferencesForm } from "@/app/preferences/preferences-form";
import { getMessages } from "@/lib/i18n/server";
import styles from "./chat.module.css";
import { ChatHeader } from "./header";

/** はじめて開いたとき。会員登録の前に、好みだけを聞く */
export async function Welcome({ member }: { member: boolean }) {
  const m = (await getMessages()).chat;
  return (
    <>
      <main className={styles.main}>
        <ChatHeader member={member} />
        <div className={styles.welcome}>
          <p>{m.welcome}</p>
          <PreferencesForm first {...await loadPreferencesForm(null)} />
        </div>
      </main>
      <TabBar current="chat" />
    </>
  );
}
