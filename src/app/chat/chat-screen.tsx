"use client";

import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { allergensPath } from "@/app/me/allergens/path";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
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
  raise: number | null;
  /** How the allergens are treated */
  allergens: string;
  notes: string[];
};

type Props = {
  /** null while the suggestions are switched off */
  set: SetCard | null;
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

/** What the app has to say, as cards: the set it picked, what to pick from, and the deadline of the order */
export function ChatScreen({ set, deadline, chosen: stored, levels, prefs, answered, choices, children }: Props) {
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

  const ids = set?.items.map((item) => item.menuId).join() ?? "";
  const [seen, setSeen] = useState<{ ids: string; changed: string[] }>({ ids, changed: [] });
  if (seen.ids !== ids) setSeen({ ids, changed: ids.split(",").filter((id) => !seen.ids.split(",").includes(id)) });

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
  const handleTap = (change: TapChange) => run(() => tap(change), () => {
    if ("levels" in change || "kinds" in change) show(change);
  });

  return (
    <>
      <main className={styles.main}>
        <h1 className={styles.hidden}>{messages.chat.title}</h1>
        <div className={styles.log}>
          {children ? children : formOpen ? (
            <PreferenceForm prefs={prefs} answered={answered} choices={choices} picking={picking} onPick={openForm}
              onClosePicker={() => closeTo("/chat?change=")} onClose={() => closeTo("/chat")} />
          ) : (
            <>
              <section className={styles.block} aria-labelledby="set" aria-busy={pending}>
                <div className={styles.head}>
                  <h2 id="set">{m.suggestion}</h2>
                  {set && set.items.length > 0 && (
                    <>
                      <span role="status">{set.adding ? m.rest(set.items.length) : m.count(set.items.length)} <b>{messages.yen(set.total)}</b></span>
                      <button type="button" className={styles.swap} aria-label={m.swap} disabled={pending}
                        onClick={() => handleTap({ swap: true })}><Icon name="change" size={22} /></button>
                    </>
                  )}
                </div>
                {!set ? (
                  <button type="button" className={styles.wide} onClick={() => openForm("weekly")}>{m.off}</button>
                ) : set.complete ? (
                  <>
                    <p className={styles.text}>{m.complete}</p>
                    <Link className="button" href="/orders">{m.toOrders}</Link>
                  </>
                ) : (
                  <>
                    {set.items.length > 0 ? (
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
                    ) : <p className={styles.text}>{messages.chat.nothing}</p>}
                    {set.notes.length > 0 && <p className={styles.notes}>{set.notes.join(messages.sentenceGap)}</p>}
                    <Link className={styles.allergens} href={allergensPath()} scroll={false}>
                      <span>{set.allergens}</span><Icon name="next" size={16} />
                    </Link>
                    {set.raise !== null && choices.budgets.includes(set.raise) && (
                      <button type="button" className={styles.wide} disabled={pending} onClick={() => handleTap({ budget: set.raise! })}>
                        {m.raise(set.raise)}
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
              {set && !set.complete && (
                <section className={styles.block} aria-label={m.choose}>
                  <div className={styles.types} role="group" aria-label={m.types}>
                    {levels.map(({ id, name }) => (
                      <button key={id} type="button" className="chip" aria-pressed={chosen.levels.includes(id)}
                        onClick={() => handleTap({ levels: toggled(chosen.levels, id) })}><Icon name={LEVEL_ICONS[id]} size={22} />{name}</button>
                    ))}
                  </div>
                  <div className={styles.kinds} role="group" aria-label={m.kinds}>
                    {FOOD_TYPES.map((kind) => (
                      <button key={kind} type="button" className="chip" aria-pressed={chosen.kinds.includes(kind)}
                        onClick={() => handleTap({ kinds: toggled(chosen.kinds, kind) })}>{messages.kinds[kind]}</button>
                    ))}
                  </div>
                  <button ref={settings} type="button" className={styles.settings} onClick={() => openForm("")}>
                    <span>{m.upTo(prefs.mealBudget)}</span><u>{m.settings}</u>
                  </button>
                </section>
              )}
              {deadline && (
                <Link className={`${styles.block} ${styles.message}`} href="/orders">
                  <span>{m.deadline(deadline)}</span><Icon name="next" />
                </Link>
              )}
            </>
          )}
        </div>
      </main>
      <TabBar current="chat" />
    </>
  );
}
