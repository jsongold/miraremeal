import { Chat } from "@/app/chat/chat";
import styles from "@/app/chat/chat.module.css";
import { CloseSheetButton, Sheet } from "@/components/sheet";
import { getMessages } from "@/lib/i18n/server";

/** The chat over the screen that opened it, which stays where it was */
export default async function ChatSheet({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, m] = await Promise.all([searchParams, getMessages()]);
  return (
    <Sheet compact label={m.chat.title}>
      <div className={styles.top}><h2>{m.chat.title}</h2><CloseSheetButton /></div>
      <Chat params={params} />
    </Sheet>
  );
}
