"use client";

import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { allergensPath } from "@/app/me/allergens/path";
import { HomeBar } from "@/components/home-bar";
import { Icon } from "@/components/icon";
import { isId } from "@/lib/ids";
import { useMessages } from "@/lib/i18n/client";
import { FOOD_TYPES } from "@/lib/options";
import type { FoodType, Level, Preferences } from "@/lib/types";
import { orderSet, tap, type TapChange } from "./actions";
import styles from "./chat.module.css";
import type { PreferenceChoices } from "./load-choices";
import { PREFERENCE_NAMES, PreferenceForm, type PreferenceName } from "./preference-form";

/** A dish of the set. extras are its side and staple, and price covers them */
export type Item = {
  offerId: string; menuId: string; name: string; image: string | null; price: number; extras: { id: string; name: string }[];
};
export type SetCard = {
  items: Item[];
  total: number;
  /** Orders already has some dishes, so the set only adds what is missing */
  adding: boolean;
  /** The week has all its meals, so there is nothing to add */
  complete: boolean;
  /** The price of one meal that would add dishes */
  raise: { budget: number; count: number } | null;
  /** How the allergens are treated */
  allergens: string;
  notes: string[];
};

type Props = {
  set: SetCard;
  /** How many dishes are in Orders */
  inOrder: number;
  /** When the dishes in Orders must be ordered. null if nothing there has a day */
  deadline: string | null;
  chosen: { levels: Level[]; kinds: FoodType[] };
  levels: { id: Level; name: string }[];
  prefs: Preferences;
  answered: boolean;
  choices: PreferenceChoices;
  /** An older plan to show instead */
  children: React.ReactNode;
};

const LEVEL_ICONS = { 1: "prepped", 2: "dish", 3: "set", 4: "fresh" } as const;
const toggled = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/** Earlier sets kept above the current one, until the screen is left */
const MAX_PAST = 5;

/** One message from the app */
function Message({ children, ref }: { children: React.ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={styles.message}>
      <span className={styles.avatar} aria-hidden="true"><Icon name="chat" size={18} /></span>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

/** A chat in which only the app writes. The user answers by tapping, in the messages or in the settings */
export function ChatScreen({ set, inOrder, deadline, chosen: stored, levels, prefs, answered, choices, children }: Props) {
  const messages = useMessages();
  const m = messages.plan;
  const router = useRouter();
  const [chosen, show] = useOptimistic(stored, (now, change: Partial<Props["chosen"]>) => ({ ...now, ...change }));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const settings = useRef<HTMLButtonElement>(null);

  // The address says whether the settings are open, and at which picker, so that the back button closes them
  const change = useSearchParams().get("change");
  const formOpen = change !== null;
  const picking = PREFERENCE_NAMES.find((name) => name === change) ?? null;

  const ids = set.items.map((item) => item.menuId).join();
  const [seen, setSeen] = useState<{ ids: string; set: SetCard; changed: string[]; past: SetCard[] }>({ ids, set, changed: [], past: [] });
  // What is tried in the settings counts as one change, when they close
  if (!formOpen && seen.ids !== ids) {
    setSeen({
      ids, set, changed: ids.split(",").filter((id) => !seen.ids.split(",").includes(id)),
      past: seen.set.items.length > 0 ? [...seen.past, seen.set].slice(-MAX_PAST) : seen.past,
    });
  }

  // The newest message starts at the top of the screen, with the earlier ones above it
  const log = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current && newest.current) log.current.scrollTop = newest.current.offsetTop - 8;
  }, [ids, formOpen]);

  // Older links point to a plan with #<group>. The server cannot see that, so ask for the plan in the address
  useEffect(() => {
    const follow = () => {
      const wanted = location.hash.slice(1);
      if (isId(wanted)) router.replace(`/chat?plan=${wanted}`);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [router]);

  // The settings button can only take focus after the settings have closed
  const wasOpen = useRef(formOpen);
  useEffect(() => {
    if (wasOpen.current && !formOpen) settings.current?.focus({ preventScroll: true });
    wasOpen.current = formOpen;
  }, [formOpen]);

  function openForm(name: PreferenceName | "") {
    window.history.pushState({ opened: true }, "", `/chat?change=${name}`);
  }
  /** Goes back if this screen opened it, or else replaces the address, since the entry before is another screen */
  function closeTo(address: string) {
    if ((window.history.state as { opened?: boolean } | null)?.opened) window.history.back();
    else window.history.replaceState(null, "", address);
  }

  function run(work: () => Promise<string | null>, first?: () => void) {
    startTransition(async () => {
      first?.();
      setError(null);
      let message: string | null;
      try {
        message = await work();
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }
  const inUse = chosen.levels.length + chosen.kinds.length;
  const handleTap = (change: TapChange) => run(() => tap(change), () => {
    if ("levels" in change || "kinds" in change) show(change);
  });

  return (
    <>
      <main className={styles.main}>
        <h1 className={styles.hidden}>{messages.chat.title}</h1>
        <div ref={log} className={styles.log}>
          {children ? children : formOpen ? (
            <PreferenceForm prefs={prefs} answered={answered} choices={choices} picking={picking} onPick={openForm}
              onClosePicker={() => closeTo("/chat?change=")} onClose={() => closeTo("/chat")}>
              <div className={styles.choices} role="group" aria-label={m.types}>
                <h3>{m.types}</h3>
                {levels.map(({ id, name }) => (
                  <button key={id} type="button" className="chip" aria-pressed={chosen.levels.includes(id)}
                    onClick={() => handleTap({ levels: toggled(chosen.levels, id) })}><Icon name={LEVEL_ICONS[id]} size={18} />{name}</button>
                ))}
              </div>
              <div className={styles.choices} role="group" aria-label={m.kinds}>
                <h3>{m.kinds}</h3>
                {FOOD_TYPES.map((kind) => (
                  <button key={kind} type="button" className="chip" aria-pressed={chosen.kinds.includes(kind)}
                    onClick={() => handleTap({ kinds: toggled(chosen.kinds, kind) })}>{messages.kinds[kind]}</button>
                ))}
              </div>
              {error && <p className="error" role="alert">{error}</p>}
            </PreferenceForm>
          ) : (
            <>
              {deadline && (
                <Message>
                  <Link className={styles.notice} href="/orders"><span>{m.deadline(deadline)}</span><Icon name="next" /></Link>
                </Message>
              )}
              {seen.past.map((past, i) => (
                <Message key={i}>
                  <div className={styles.past}>
                    <span>{m.count(past.items.length)} {messages.yen(past.total)}</span>
                    <div>{past.items.map((item) => item.image && <Image key={item.menuId} src={item.image} alt={item.name} width={40} height={30} />)}</div>
                  </div>
                </Message>
              ))}
              <Message ref={newest}>
                <section className={styles.block} aria-label={m.suggestion} aria-busy={pending}>
                  <p className={styles.text} role="status">{set.complete ? m.complete : set.items.length > 0 ? m.intro(set.items.length, prefs.mealBudget) : messages.chat.nothing}</p>
                  {set.items.length > 0 && (
                    <div className={styles.head}>
                      <h2>{m.suggestion}</h2>
                      <span>{set.adding ? m.rest(set.items.length) : m.count(set.items.length)} <b>{messages.yen(set.total)}</b></span>
                      <button type="button" className={styles.swap} aria-label={m.swap} disabled={pending}
                        onClick={() => handleTap({ swap: true })}><Icon name="change" size={22} /></button>
                    </div>
                  )}
                  {set.complete ? (
                    <Link className="button" href="/orders">{m.toOrders}</Link>
                  ) : (
                    <>
                      {set.items.length > 0 && (
                        <ul className={styles.tiles}>
                          {set.items.map((item) => (
                            <li key={item.menuId} className={styles.tile} data-changed={seen.changed.includes(item.menuId) || undefined}>
                              <Link href={`/items/${item.offerId}`} scroll={false} aria-label={m.details(item.name)}>
                                {item.image ? <Image className={styles.picture} src={item.image} alt="" width={180} height={135} />
                                  : <span className={styles.picture} />}
                              </Link>
                              <div className={styles.caption}>
                                {item.name}
                                {item.extras.map((extra) => <Link key={extra.id} href={`/items/${extra.id}`} scroll={false}>＋{extra.name}</Link>)}
                                <b>{messages.yen(item.price)}</b>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      {set.notes.length > 0 && <p className={styles.notes}>{set.notes.join(messages.sentenceGap)}</p>}
                      <Link className={styles.allergens} href={allergensPath()} scroll={false}>
                        <span>{set.allergens}</span><Icon name="next" size={16} />
                      </Link>
                      {set.raise && choices.budgets.includes(set.raise.budget) && (
                        <button type="button" className={styles.wide} disabled={pending} onClick={() => handleTap({ budget: set.raise!.budget })}>
                          {m.raise(set.raise.budget, set.raise.count)}
                        </button>
                      )}
                      {error && <p className="error" role="alert">{error}</p>}
                      {set.items.length > 0 && (
                        <button type="button" className={`button ${styles.order}`} disabled={pending}
                          onClick={() => run(() => orderSet(set.items.map((item) => item.offerId)))}>{m.order(set.items.length)}</button>
                      )}
                    </>
                  )}
                </section>
              </Message>
            </>
          )}
        </div>
      </main>
      <HomeBar current="chat" inOrder={inOrder}>
        <button ref={settings} type="button" aria-expanded={formOpen} onClick={() => (formOpen ? closeTo("/chat") : openForm(""))}>
          <Icon name="filter" size={24} />{m.settings}{inUse > 0 && ` ${inUse}`}
        </button>
      </HomeBar>
    </>
  );
}
