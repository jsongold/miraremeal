"use client";

import { unstable_rethrow, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { isId } from "@/lib/ids";
import { useMessages } from "@/lib/i18n/client";
import type { CardName, Level, Preferences, Taps } from "@/lib/types";
import { reviewPreview, save, tap, type TapChange } from "./actions";
import styles from "./chat.module.css";
import type { PreferenceChoices } from "./load-choices";
import { PREFERENCE_NAMES, PreferenceForm, type PreferenceName } from "./preference-form";
import { type CardDishes, type Chosen, type Item, Picture, TapCard, Tile } from "./tap-card";

export type Suggestion = {
  /** null until it is stored */
  proposalId: string | null;
  groupId: string;
  items: Item[];
  total: number;
  saved: boolean;
  /** Menu IDs of the items that were just changed on another screen */
  changed: string[];
  /** The price of one meal that would fill more of the week */
  raise: number | null;
  notes: string[];
};

type Props = {
  /** null if nothing can be ordered */
  suggestion: Suggestion | null;
  taps: Taps;
  /** Names of the liked and avoided dishes, by menu ID */
  names: Record<string, string>;
  cards: CardDishes;
  levels: { id: Level; name: string }[];
  prefs: Preferences;
  choices: PreferenceChoices;
  /** Another plan to show instead of the suggestion and the cards */
  children: React.ReactNode;
};

const ORDER: readonly CardName[] = ["dishes", "more", "types", "fat", "budget", "allergens"];

/** What a tap changes on the screen before it is stored */
function changeOf(now: Chosen, change: TapChange | null): Partial<Chosen> {
  if (!change) return {};
  if ("dish" in change) {
    const add = (list: string[], on: boolean) => [...list.filter((id) => id !== change.dish), ...(on ? [change.dish] : [])];
    return { likes: add(now.likes, change.mark === "like"), avoids: add(now.avoids, change.mark === "avoid") };
  }
  if ("allergens" in change) {
    return { allergens: change.allergens, allergensAnswered: change.allergens.length > 0 || change.none === true };
  }
  return change;
}

/** The suggestion, one card to tap below it, and a bar that always shows the items */
export function ChatScreen({ suggestion, taps, names, cards, levels, prefs, choices, children }: Props) {
  const messages = useMessages();
  const m = messages.plan;
  const router = useRouter();
  const [chosen, show] = useOptimistic<Chosen, { change: TapChange | null; done: CardName | null }>(
    { ...taps, budget: prefs.mealBudget, allergens: prefs.excludedAllergens },
    (now, { change, done }) => ({ ...now, ...changeOf(now, change), done: done ? [...now.done, done] : now.done }),
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** A card opened from its label */
  const [opened, setOpened] = useState<CardName | null>(null);
  const [more, setMore] = useState(false);
  /** Taps that changed the suggestion so far */
  const [count, setCount] = useState(0);
  const [note, setNote] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  // The address says whether the settings are open, and at which picker, so that the back button closes them.
  // ?ask=<plan> opens the allergens, because they must be answered before the review of that plan
  const params = useSearchParams();
  const change = params.get("change");
  const formOpen = change !== null;
  const picking = PREFERENCE_NAMES.find((name) => name === change) ?? null;
  // Once answered and finished, the address no longer counts, for example after coming back from the review
  const ask = chosen.allergensAnswered && chosen.done.includes("allergens") ? null : params.get("ask");

  const items = suggestion?.items ?? [];
  const ids = items.map((item) => item.menuId).join();
  const [seen, setSeen] = useState({ ids, count, changed: suggestion?.changed ?? [] });
  if (seen.ids !== ids || seen.count !== count) {
    const before = seen.ids.split(",");
    setSeen({ ids, count, changed: items.map((item) => item.menuId).filter((id) => !before.includes(id)) });
  }

  // Tells screen readers what each tap did
  const told = useRef({ count: 0, ids });
  const total = suggestion?.total ?? 0;
  useEffect(() => {
    if (told.current.count === count && told.current.ids === ids) return;
    const before = told.current.ids ? told.current.ids.split(",") : [];
    const after = ids ? ids.split(",") : [];
    const changed = after.filter((id) => !before.includes(id)).length;
    told.current = { count, ids };
    setNote(after.length === 0 ? messages.chat.nothing
      : after.length !== before.length ? m.resized(after.length, total)
      : changed > 0 ? m.changed(changed, total) : m.unchanged);
  }, [count, ids, total, m, messages]);

  const useful: Record<CardName, boolean> = {
    dishes: cards.dishes.length > 0,
    more: cards.dishes.length > 3 && cards.dishes.slice(0, 3).every((dish) => chosen.avoids.includes(dish.menuId)),
    types: true, fat: cards.fat !== null, budget: true, allergens: true,
  };
  const active = ask !== null ? "allergens" : opened ?? ORDER.find((name) => useful[name] && !chosen.done.includes(name)) ?? null;

  const asking = ask !== null && !chosen.allergensAnswered;
  const shown = useRef({ active, asking });
  useEffect(() => {
    if (shown.current.active === active && shown.current.asking === asking) return;
    shown.current = { active, asking };
    card.current?.scrollIntoView({ block: "nearest" });
    // The button that was pressed may be gone with its card
    if (document.activeElement === document.body) (card.current ?? next.current)?.focus({ preventScroll: true });
  }, [active, asking]);

  // Older links point to a plan with #<group>. The server cannot see that, so ask for the plan in the address
  const groupId = suggestion?.groupId;
  useEffect(() => {
    const follow = () => {
      const wanted = location.hash.slice(1);
      if (isId(wanted) && wanted !== groupId) router.replace(`/chat?plan=${wanted}`);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [groupId, router]);

  // Coming back from the review, the question is already answered
  const answeredBefore = useRef(taps.allergensAnswered);
  useEffect(() => {
    if (answeredBefore.current && new URLSearchParams(location.search).has("ask")) window.history.replaceState(null, "", "/chat");
  }, []);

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

  function run(work: () => Promise<string | null>, first?: () => void, after?: () => void) {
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
      startTransition(() => {
        setError(message);
        if (!message) after?.();
      });
    });
  }

  function handleTap(change: TapChange | null, done: CardName | null) {
    const review = done === "allergens" && change && ask !== null ? ask : null;
    if (done) setOpened(null);
    run(() => tap(change, done, review), () => show({ change, done }), () => { if (change) setCount((n) => n + 1); });
  }

  function skip() {
    if (!active) return;
    if (ask !== null) window.history.replaceState(null, "", "/chat");
    if (chosen.done.includes(active)) setOpened(null);
    else handleTap(null, active);
  }

  function decide() {
    const id = suggestion?.proposalId ?? null;
    if (!chosen.allergensAnswered) {
      window.history.replaceState(null, "", `/chat?ask=${id ?? ""}`);
      setNote(m.askFirst);
    } else if (id) {
      if (ask !== null) window.history.replaceState(null, "", "/chat");
      router.push(`/checkout/${ask || id}`);
    } else run(reviewPreview);
  }

  const labelled = (key: string, label: string, aria: string, onClick: () => void) => (
    <button key={key} type="button" aria-label={aria} onClick={onClick}><span>{label}</span></button>
  );
  const fix = (name: CardName, label: string) => labelled(name, label, m.correct(label), () => setOpened(name));
  const unmark = (menuId: string, label: string) =>
    labelled(menuId, label, m.unmark(label), () => handleTap({ dish: menuId, mark: null }, null));
  const nameOf = (menuId: string) => names[menuId] ?? [...items, ...cards.dishes].find((d) => d.menuId === menuId)?.name ?? "";
  const without = choices.allergens.filter(({ id }) => chosen.allergens.includes(id)).map(({ name }) => name);

  if (children) return <><main className={styles.main}><h1 className={styles.hidden}>{messages.chat.title}</h1><div className={styles.log}>{children}</div></main><TabBar current="chat" /></>;
  return (
    <>
      <main className={styles.main}>
        <h1 className={styles.hidden}>{messages.chat.title}</h1>
        {!formOpen && (
          <div className={styles.top}>
            <div className={styles.labels} role="group" aria-label={m.learned}>
              {chosen.likes.map((id) => unmark(id, m.likes(nameOf(id))))}
              {chosen.avoids.map((id) => unmark(id, m.avoids(nameOf(id))))}
              {chosen.levels.length > 0 && fix("types", messages.list(levels.filter(({ id }) => chosen.levels.includes(id)).map(({ name }) => name)))}
              {chosen.fat && cards.fat && fix("fat", m[chosen.fat])}
              {fix("budget", m.upTo(chosen.budget))}
              {chosen.allergensAnswered && fix("allergens", without.length > 0 ? m.withoutNames(without) : m.withoutNone)}
            </div>
            <button ref={settings} type="button" className={styles.settings} onClick={() => openForm("")}>{m.settings}</button>
          </div>
        )}
        <div className={styles.log}>
          {formOpen ? (
            <PreferenceForm prefs={prefs} answered={taps.allergensAnswered} choices={choices} picking={picking} onPick={openForm}
              onClosePicker={() => closeTo("/chat?change=")} onClose={() => closeTo("/chat")} />
          ) : (
            <>
              <section className={styles.block} aria-label={m.suggestion} aria-busy={pending}>
                {suggestion ? (
                  <>
                    <ul className={styles.tiles}>
                      {items.map((item) => (
                        <Tile key={item.menuId} dish={item} item={item} chosen={chosen} changed={seen.changed.includes(item.menuId)}
                          onTap={(mark) => handleTap({ dish: item.menuId, mark }, null)} />
                      ))}
                    </ul>
                    <div className={styles.notes}>
                      <p>{suggestion.notes.join(messages.sentenceGap)}</p>
                      {suggestion.proposalId && (
                        <button type="button" className="chip" aria-pressed={suggestion.saved} disabled={pending}
                          onClick={() => run(() => save(suggestion.proposalId!, !suggestion.saved))}>{m.save}</button>
                      )}
                    </div>
                    {suggestion.raise !== null && choices.budgets.includes(suggestion.raise) && (
                      <button type="button" className={styles.raise} onClick={() => handleTap({ budget: suggestion.raise! }, null)}>
                        {m.raise(suggestion.raise)}
                      </button>
                    )}
                  </>
                ) : <p>{messages.chat.nothing}</p>}
              </section>
              {active && (
                <div key={active} ref={card} className={`${styles.block} ${styles.card}`} tabIndex={-1}>
                  <TapCard name={active} cards={cards} levels={levels} choices={choices} chosen={chosen} more={more}
                    onMore={() => setMore(true)} onTap={(change, done) => handleTap(change, done ? active : null)} />
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {!formOpen && (
        <div className={styles.bar}>
          {error && <p className="error" role="alert">{error}</p>}
          <p role="status" className={asking || items.length === 0 ? styles.note : styles.hidden}>{asking ? m.askFirst : note}</p>
          <div>
            <ul className={styles.mini}>
              {items.map((item) => (
                <li key={item.menuId} data-changed={seen.changed.includes(item.menuId) || undefined}>
                  <Picture src={item.image} /><span className={styles.hidden}>{item.name}</span>
                </li>
              ))}
            </ul>
            <span className={styles.sum}>{m.count(items.length)}<b>{messages.yen(total)}</b></span>
            {active && <button type="button" className={styles.skip} aria-label={m.skip} onClick={skip}><Icon name="skip" size={24} /></button>}
            <button ref={next} type="button" className={active ? styles.check : styles.decide} aria-label={active ? m.decide : undefined}
              disabled={items.length === 0 || pending} onClick={decide}>{active ? <Icon name="check" size={24} /> : m.decide}</button>
          </div>
        </div>
      )}
      <TabBar current="chat" />
    </>
  );
}
