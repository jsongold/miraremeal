"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, use, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import { search, send } from "./actions";
import styles from "./chat.module.css";
import { Composer } from "./composer";
import { type Draft, toConditions } from "./conditions";
import { ChatHeader } from "./header";
import { Panel } from "./panel";

const OpenPanel = createContext<(opener: HTMLElement) => void>(() => {});

/** チャットの中から操作パネルを開くボタン */
export function OpenPanelButton() {
  const open = use(OpenPanel);
  const m = useMessages().chat;
  return (
    <button type="button" className={`chip ${styles.openPanel}`} onClick={(e) => open(e.currentTarget)}>
      <Icon name="sliders" />
      {m.openPanel}
    </button>
  );
}

type Props = {
  newestId: string | null;
  registered: Draft;
  searched: Draft;
  excluded: string[];
  children: React.ReactNode;
};

/** 会話の並びと、その下の入力欄、操作パネル */
export function ChatScreen({ newestId, registered, searched, excluded, children }: Props) {
  const m = useMessages().chat;
  const log = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const shownId = useRef<string | null>(undefined);
  const [panelOpen, setPanelOpen] = useState(false);
  // 失敗した検索や、結果に条件が残らない検索のあとでも、同じ条件で開き直せるようにする
  const [requested, setRequested] = useState<Draft | null>(null);
  /** 返事を待っている間だけ、先に見せておく文 */
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  // 開いた直後は最新の1件、操作のあとは自分の依頼が、上に来るようにする
  useLayoutEffect(() => {
    if (!log.current || newestId === shownId.current) return;
    const first = shownId.current === undefined;
    // 食事を変える画面から戻ったときは、その提案を見せる
    const returned = first && location.hash && document.getElementById(location.hash.slice(1));
    const target = returned ? returned : first
      ? end.current?.previousElementSibling
      : [...log.current.querySelectorAll("[data-role=user]")].at(-1);
    target?.scrollIntoView({ block: "start", behavior: first ? "instant" : "auto" });
    shownId.current = newestId;
  }, [newestId]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pending) end.current?.scrollIntoView({ block: "end" });
  }, [pending]);

  // 入力欄は、パネルが閉じて表示が戻ったあとでないとフォーカスできない
  useEffect(() => {
    if (panelOpen) return;
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
  }, [panelOpen]);

  function openPanel(from: HTMLElement) {
    opener.current = from;
    setPanelOpen(true);
  }

  function request(label: string, action: () => Promise<string | null>, onDone?: (sent: boolean) => void) {
    setError(null);
    setStatus(label);
    startTransition(async () => {
      let message: string | null;
      try {
        message = await action();
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = m.networkError;
      }
      startTransition(() => {
        setError(message);
        setSending(null);
        onDone?.(message === null);
      });
    });
  }

  function handleSearch(draft: Draft) {
    setRequested(draft);
    setPanelOpen(false);
    request(m.searching, () => search(toConditions(draft)));
  }

  function handleSend(text: string): Promise<boolean> {
    setSending(text);
    return new Promise((resolve) => request(m.sending, () => send(text), resolve));
  }

  return (
    <OpenPanel value={openPanel}>
      <main className={styles.main}>
        <ChatHeader />
        <div ref={log} className={styles.log} role="log" aria-label={m.log} aria-busy={pending} tabIndex={0}>
          {children}
          {pending && sending !== null && <div className={styles.entry} data-role="user"><p>{sending}</p></div>}
          {pending && <p className={styles.thinking}>{status}</p>}
          <div ref={end} />
        </div>
      </main>

      {panelOpen && (
        <Panel
          initial={requested ?? searched}
          registered={registered}
          excluded={excluded}
          pending={pending}
          onSearch={handleSearch}
          onClose={() => setPanelOpen(false)}
        />
      )}

      <div className={styles.dock} hidden={panelOpen}>
        {error && <p className="error" role="alert">{error}</p>}
        <Composer pending={pending} onSend={handleSend} onOpenPanel={openPanel} />
      </div>
      <div hidden={panelOpen}><TabBar current="chat" /></div>
    </OpenPanel>
  );
}
