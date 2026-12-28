"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, use, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import type { PanelSettings } from "@/lib/settings";
import type { PanelConditions, Preferences } from "@/lib/types";
import { search, send } from "./actions";
import styles from "./chat.module.css";
import { Composer } from "./composer";
import { type Draft, draftFrom, toConditions } from "./conditions";
import { ChatHeader } from "./header";
import type { PreferenceChoices } from "./load-choices";
import { Panel } from "./panel";
import { PreferenceTalk } from "./preference-talk";
import { type Step, STEPS } from "./question";

const OpenPanel = createContext<(opener: HTMLElement, conditions?: PanelConditions) => void>(() => {});

/** チャットの中から操作パネルを開くボタン。conditions を渡すと、その条件で開く */
export function OpenPanelButton({ conditions }: { conditions?: PanelConditions }) {
  const open = use(OpenPanel);
  const m = useMessages().chat;
  return (
    <button type="button" className={`chip ${styles.openPanel}`} onClick={(e) => open(e.currentTarget, conditions)}>
      <Icon name="sliders" />
      {conditions ? m.editConditions : m.openPanel}
    </button>
  );
}

type Props = {
  newestId: string | null;
  registered: Draft;
  searched: Draft;
  settings: PanelSettings;
  prefs: Preferences;
  choices: PreferenceChoices;
  /** ほかの画面から好みを変えに来たとき。質問の名前なら、その質問から始める */
  change: string | null;
  children: React.ReactNode;
};

/** 会話の並びと、その下の入力欄、操作パネル */
export function ChatScreen({ newestId, registered, searched, settings, prefs, choices, change, children }: Props) {
  const m = useMessages().chat;
  const log = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const shownId = useRef<string | null>(undefined);
  const [panelOpen, setPanelOpen] = useState(false);
  /** 「条件を直す」で開いたときの、前の結果の条件 */
  const [editing, setEditing] = useState<Draft | null>(null);
  // 失敗した検索や、結果に条件が残らない検索のあとでも、同じ条件で開き直せるようにする
  const [requested, setRequested] = useState<Draft | null>(null);
  /** 返事を待っている間だけ、先に見せておく文 */
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  /** 好みを変える会話。null の間は出さない */
  const [talk, setTalk] = useState<{ first: Step | null } | null>(
    change === null ? null : { first: STEPS.find((step) => step === change) ?? null },
  );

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

  function openPanel(from: HTMLElement, conditions?: PanelConditions) {
    setEditing(conditions ? draftFrom(conditions, registered, settings) : null);
    opener.current = from;
    setPanelOpen(true);
  }

  function closeTalk() {
    setTalk(null);
    // 読み込み直したときに、また始まらないようにする
    if (change !== null) window.history.replaceState(null, "", "/chat");
  }

  function request(label: string, action: () => Promise<string | null>, onDone?: (sent: boolean) => void) {
    closeTalk();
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
          {talk && <PreferenceTalk prefs={prefs} choices={choices} first={talk.first} onClose={closeTalk} />}
          {pending && sending !== null && <div className={styles.entry} data-role="user"><p>{sending}</p></div>}
          {pending && <p className={styles.thinking}>{status}</p>}
          <div ref={end} />
        </div>
      </main>

      {panelOpen && (
        <Panel
          initial={editing ?? requested ?? searched}
          registered={registered}
          settings={settings}
          efforts={choices.efforts}
          excluded={choices.allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name)}
          onChangePreferences={(first) => {
            opener.current = null;
            setPanelOpen(false);
            setTalk({ first });
          }}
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
