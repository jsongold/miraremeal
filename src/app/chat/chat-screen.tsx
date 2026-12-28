"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, use, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import { search, send } from "./actions";
import styles from "./chat.module.css";
import { type Draft, TEXT_MAX, toConditions } from "./conditions";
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
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  // 開いた直後は最新の1件、操作のあとは自分の依頼が、上に来るようにする
  useLayoutEffect(() => {
    if (!log.current || newestId === shownId.current) return;
    const first = shownId.current === undefined;
    const target = first
      ? log.current.lastElementChild
      : [...log.current.querySelectorAll("[data-role=user]")].at(-1);
    target?.scrollIntoView({ block: "start", behavior: first ? "instant" : "auto" });
    shownId.current = newestId;
  }, [newestId]);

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

  function request(label: string, action: () => Promise<string | null>, onSuccess?: () => void) {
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
        if (message === null) onSuccess?.();
      });
    });
  }

  function handleSearch(draft: Draft) {
    setRequested(draft);
    setPanelOpen(false);
    request(m.searching, () => search(toConditions(draft)));
  }

  function handleSend(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !text.trim()) return;
    request(m.sending, () => send(text), () => setText(""));
  }

  return (
    <OpenPanel value={openPanel}>
      <main className={styles.main}>
        <header className={styles.header}><h1>{m.title}</h1></header>
        <div ref={log} className={styles.log} role="log" aria-label={m.log} aria-busy={pending} tabIndex={0}>
          {children}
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
        <form className={styles.composer} onSubmit={handleSend}>
          <button type="button" className={styles.sliders} aria-label={m.openPanel} aria-expanded={panelOpen}
            onClick={(e) => openPanel(e.currentTarget)}>
            <Icon name="sliders" size={22} />
          </button>
          <input
            type="text"
            value={text}
            maxLength={TEXT_MAX}
            readOnly={pending}
            autoComplete="off"
            enterKeyHint="send"
            aria-label={m.placeholder}
            aria-describedby="composer-note"
            placeholder={m.placeholder}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Safari では、変換を決める Enter の isComposing が false になり、keyCode だけが 229 になる
              if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
            }}
          />
          <button type="submit" className={styles.send} aria-label={m.send} aria-disabled={pending}>
            <Icon name="send" />
          </button>
        </form>
        <p id="composer-note" className={styles.note} hidden={pending}>{m.privacy}</p>
        <p className={styles.note} role="status">{pending && status}</p>
      </div>
      <div hidden={panelOpen}><TabBar current="chat" /></div>
    </OpenPanel>
  );
}
