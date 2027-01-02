"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Answer } from "@/api/call";
import { send } from "@/api/client";
import { Icon } from "@/components/icon";
import type { ChatChange } from "@/lib/dish-chat";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../shop.module.css";
import { useAsk } from "../use-ask";

const t = shopText.chat;
type Reply = Answer<"POST /shop/chat">;
function notesOf({ isStopped, drafts, changes, unclear, unread }: Reply): string[] {
  if (isStopped) return [t.stopped];
  const notes = [...unclear.map((names) => t.unclear(names.join("、"))), ...unread.map(t.unread)];
  return notes.length + drafts.length + changes.length === 0 ? [t.nothing] : notes;
}
const show = ({ field, from, to }: ChatChange) => [from, to].map((value) =>
  value === null ? t.empty : field === "price" ? shopText.yen(value as number)
  : field === "status" ? shopText.dishes.status[value as "published"] : shopText.dishes.perDay(value as number)).join(" → ");

/** Changes that wait for the shop, and can be undone after */
function Changes({ changes }: { changes: ChatChange[] }) {
  const [state, setState] = useState<{ step: "ask" | "dropped" | "undone" } | { step: "done"; batchId: string }>({ step: "ask" });
  const { ask, pending, result } = useAsk();
  return (
    <div className={styles.reply}>
      <p>{t.confirm}</p>
      <ul>{changes.map((c) => <li key={`${c.id} ${c.field}`}><b>{c.name}</b><br />{t.fields[c.field]} {show(c)}</li>)}</ul>
      {result && !result.ok && <p className="error" role="alert">{result.message}</p>}
      {state.step === "ask" && (
        <div className={styles.actions}>
          <button className={styles.dark} disabled={pending} onClick={() => ask(async () => {
            const list = changes.map(({ id, field, from, to }) => ({ id, set: { [field]: to }, seen: { [field]: from } }));
            setState({ step: "done", ...(await send("POST /shop/dishes/changes", { body: { changes: list, source: "chat" } })) });
          })}>{t.apply}</button>
          <button disabled={pending} onClick={() => setState({ step: "dropped" })}>{shopText.cancel}</button>
        </div>
      )}
      {state.step === "done" && (
        <div className={styles.actions}>
          <span role="status">{t.applied}</span>
          <button disabled={pending} onClick={() => ask(async () => {
            await send("POST /shop/dishes/undo", { body: { batchId: state.batchId } });
            setState({ step: "undone" });
          })}>{t.undo}</button>
        </div>
      )}
      {(state.step === "dropped" || state.step === "undone") && <p role="status">{t[state.step]}</p>}
    </div>
  );
}

export function Chat() {
  const [log, setLog] = useState<({ mine: string } | { reply: Reply } | { error: string })[]>([]);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  // In braces, because newer browsers return a promise here and React would call it as a cleanup
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log]);
  const submit = () => {
    const sent = text.trim();
    if (!sent || pending) return;
    setText("");
    setLog((l) => [...l, { mine: sent }]);
    start(async () => {
      const entry = await send("POST /shop/chat", { body: { text: sent } }).then((reply) => ({ reply }), () => ({ error: shopText.failed }));
      setLog((l) => [...l, entry]);
      if ("reply" in entry && entry.reply.drafts.length > 0) router.refresh();
    });
  };
  return (
    <section className={styles.chat} aria-label={t.title}>
      <div className={styles.log} aria-live="polite">
        <p className={styles.reply}>{t.hello}</p>
        {log.map((entry, i) => "mine" in entry ? <p key={i} className={styles.mine}>{entry.mine}</p>
          : "error" in entry ? <p key={i} className="error">{entry.error}</p> : (
            <div key={i} className={styles.stack}>
              {entry.reply.drafts.length > 0 && (
                <div className={styles.reply}>
                  <p>{t.drafts(entry.reply.drafts.length)}</p>
                  <ul>{entry.reply.drafts.map(({ id, name }) => (
                    <li key={id}><b>{name}</b><br /><Link href={`/admin/dishes/${id}`}>{t.open}</Link></li>
                  ))}</ul>
                </div>
              )}
              {entry.reply.changes.length > 0 && <Changes changes={entry.reply.changes} />}
              {notesOf(entry.reply).map((note) => <p key={note} className={styles.reply}>{note}</p>)}
            </div>
          ))}
        <div ref={end} />
      </div>
      <form className={styles.send} onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={2000}
          aria-label={t.message} placeholder={t.placeholder}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
        <button className={styles.dark} disabled={pending || !text.trim()} aria-label={t.send}><Icon name="forward" /></button>
      </form>
    </section>
  );
}
