"use client";

import { unstable_rethrow, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import { PRIORITIES, QUICK_WEEKS } from "@/lib/options";
import type { PanelSettings } from "@/lib/settings";
import type { PanelConditions, Preferences } from "@/lib/types";
import { quickSearch, search, send, tune } from "./actions";
import styles from "./chat.module.css";
import { Composer } from "./composer";
import { type Draft, draftFrom, toConditions } from "./conditions";
import { ChatHeader } from "./header";
import type { PreferenceChoices } from "./load-choices";
import { Panel } from "./panel";
import { PREFERENCE_NAMES, PreferenceForm, type PreferenceName } from "./preference-form";

const OpenPanel = createContext<(opener: HTMLElement, conditions?: PanelConditions) => void>(() => {});

/** A button in the chat that opens the search panel, with the given conditions if any */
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
  /** The suggestion that hints update, or null if there is none */
  currentId: string | null;
  newestId: string | null;
  registered: Draft;
  searched: Draft;
  settings: PanelSettings;
  prefs: Preferences;
  choices: PreferenceChoices;
  children: React.ReactNode;
};

/** The conversation, with the input and the search panel below */
export function ChatScreen({ currentId, newestId, registered, searched, settings, prefs, choices, children }: Props) {
  const messages = useMessages();
  const m = messages.chat;
  const log = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const shownId = useRef<string | null>(undefined);
  const [panelOpen, setPanelOpen] = useState(false);
  /** The conditions of an earlier result, when opened with "Edit conditions" */
  const [editing, setEditing] = useState<Draft | null>(null);
  // Lets the panel reopen with the same conditions after a search that failed or left none in its result
  const [requested, setRequested] = useState<Draft | null>(null);
  /** Text shown early, only while waiting for the reply */
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  // The address says whether the preferences are open, and at which picker, so that the back button closes them
  const change = useSearchParams().get("change");
  const formOpen = change !== null;
  const picking = PREFERENCE_NAMES.find((name) => name === change) ?? null;
  const excluded = choices.allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name);

  // Keep the latest entry at the top when opened, and the user's own request after an action
  useLayoutEffect(() => {
    if (!log.current || newestId === shownId.current) return;
    const first = shownId.current === undefined;
    // Coming back from editing a meal, show its proposal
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

  // The input can only take focus after the panel or form has closed and the input is visible again
  useEffect(() => {
    if (panelOpen || formOpen) return;
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
  }, [panelOpen, formOpen]);

  function openPanel(from: HTMLElement, conditions?: PanelConditions) {
    setEditing(conditions ? draftFrom(conditions, registered, settings) : null);
    opener.current = from;
    setPanelOpen(true);
  }

  function openForm(name: PreferenceName | "") {
    window.history.pushState({ opened: true }, "", `/chat?change=${name}`);
  }
  /** Goes back if this screen opened it, or else replaces the address, since the entry before is another screen */
  function closeTo(address: string) {
    if ((window.history.state as { opened?: boolean } | null)?.opened) window.history.back();
    else window.history.replaceState(null, "", address);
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

  function handleSearch(chosen: Draft) {
    // The panel does not show the days, so an earlier search must not bring back others than the preferences
    const draft = { ...chosen, lunchDays: registered.lunchDays, dinnerDays: registered.dinnerDays };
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
          {formOpen ? (
            <PreferenceForm prefs={prefs} choices={choices} picking={picking} onPick={openForm}
              onClosePicker={() => closeTo("/chat?change=")} onClose={() => closeTo("/chat")} />
          ) : children}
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
          excluded={excluded}
          onChangePreferences={(first) => {
            opener.current = null;
            setPanelOpen(false);
            openForm(first ?? "");
          }}
          pending={pending}
          onSearch={handleSearch}
          onClose={() => setPanelOpen(false)}
        />
      )}

      <div className={styles.dock} hidden={panelOpen || formOpen}>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className={styles.allergens} onClick={(e) => {
          opener.current = e.currentTarget;
          openForm("allergens");
        }}>
          <span>{messages.panel.excluded(excluded)}</span><u>{messages.panel.changeExcluded}</u>
        </button>
        <div className={styles.quick} role="group" aria-label={m.quick}>
          {currentId === null
            ? QUICK_WEEKS.map((week) => (
                <button key={week} type="button" className="chip" disabled={pending}
                  onClick={() => request(m.searching, () => quickSearch(week))}>
                  {messages.talk.weeks[week]}
                </button>
              ))
            : PRIORITIES.map((by) => (
                <button key={by} type="button" className="chip" disabled={pending}
                  onClick={() => request(m.tuning, () => tune(currentId, by))}>
                  {messages.cards.tunings[by]}
                </button>
              ))}
        </div>
        <Composer pending={pending} onSend={handleSend} onOpenPanel={openPanel} />
      </div>
      <div hidden={panelOpen}><TabBar current="chat" /></div>
    </OpenPanel>
  );
}
