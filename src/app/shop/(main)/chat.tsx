"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import type { ChatChange } from "@/lib/dish-chat";
import { shopText } from "@/lib/i18n/shop-ja";
import { applyChat, type ChatReply, sendChat, undoChat } from "../actions";
import styles from "../shop.module.css";

const t = shopText.chat;
const show = ({ field, from, to }: ChatChange) => [from, to].map((value) =>
  value === null ? t.empty : field === "price" ? shopText.yen(value as number)
  : field === "status" ? shopText.dishes.status[value as "published"] : shopText.dishes.perDay(value as number)).join(" → ");

/** Changes that wait for the shop, and can be undone after */
function Changes({ changes }: { changes: ChatChange[] }) {
  const [state, setState] = useState<{ step: "ask" | "dropped" | "undone" } | { step: "done"; batchId: string }>({ step: "ask" });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (work: () => Promise<string | void>) => start(async () => setError((await work().catch(() => shopText.failed)) ?? ""));
  return (
    <div className={styles.reply}>
      <p>{t.confirm}</p>
      <ul>{changes.map((c) => <li key={`${c.id} ${c.field}`}><b>{c.name}</b><br />{t.fields[c.field]} {show(c)}</li>)}</ul>
      {error && <p className="error" role="alert">{error}</p>}
      {state.step === "ask" && (
        <div className={styles.actions}>
          <button className={styles.dark} disabled={pending} onClick={() => run(async () => {
            const result = await applyChat(changes);
            if ("error" in result) return result.error;
            setState({ step: "done", batchId: result.batchId });
          })}>{t.apply}</button>
          <button disabled={pending} onClick={() => setState({ step: "dropped" })}>{shopText.cancel}</button>
        </div>
      )}
      {state.step === "done" && (
        <div className={styles.actions}>
          <span role="status">{t.applied}</span>
          <button disabled={pending} onClick={() => run(async () => {
            const result = await undoChat(state.batchId);
            if (!result.ok) return result.message;
            setState({ step: "undone" });
          })}>{t.undo}</button>
        </div>
      )}
      {(state.step === "dropped" || state.step === "undone") && <p role="status">{t[state.step]}</p>}
    </div>
  );
}

export function Chat() {
  const [log, setLog] = useState<({ mine: string } | { reply: ChatReply } | { error: string })[]>([]);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  // In braces, because newer browsers return a promise here and React would call it as a cleanup
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log]);
  const send = () => {
    const sent = text.trim();
    if (!sent || pending) return;
    setText("");
    setLog((l) => [...l, { mine: sent }]);
    start(async () => {
      const entry = await sendChat(sent).then((reply) => ({ reply }), () => ({ error: shopText.failed }));
      setLog((l) => [...l, entry]);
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
                    <li key={id}><b>{name}</b><br /><Link href={`/shop/dishes/${id}`}>{t.open}</Link></li>
                  ))}</ul>
                </div>
              )}
              {entry.reply.changes.length > 0 && <Changes changes={entry.reply.changes} />}
              {entry.reply.notes.map((note) => <p key={note} className={styles.reply}>{note}</p>)}
            </div>
          ))}
        <div ref={end} />
      </div>
      <form className={styles.send} onSubmit={(event) => { event.preventDefault(); send(); }}>
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={2000}
          aria-label={t.message} placeholder={t.placeholder}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
        <button className={styles.dark} disabled={pending || !text.trim()} aria-label={t.send}><Icon name="forward" /></button>
      </form>
    </section>
  );
}
