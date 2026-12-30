"use client";

import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { allergensPath } from "@/app/me/allergens/path";
import { Icon } from "@/components/icon";
import { isId } from "@/lib/ids";
import { useMessages } from "@/lib/i18n/client";
import type { PastSet, Reaction } from "@/lib/inbox";
import { orderSet, reactToDeadline, reactToSet, readInbox, swapSet } from "./actions";
import styles from "./chat.module.css";

/** A dish of the set. extras are its side and staple, and price covers them */
export type Item = {
  offerId: string; menuId: string; name: string; image: string | null; price: number; extras: { id: string; name: string }[];
};
export type SetCard = {
  key: string;
  items: Item[];
  total: number;
  /** Orders already has some dishes, so the set only adds what is missing */
  adding: boolean;
  /** The week has all its meals, so there is nothing to add */
  complete: boolean;
  /** Some meals have no dish that fits */
  short: boolean;
  /** How the allergens are treated */
  allergens: string;
  notes: string[];
};

type Props = {
  set: SetCard;
  reaction: Reaction | null;
  /** Earlier sets, oldest first */
  past: PastSet[];
  /** Messages that are new, until this has been shown */
  unread: number;
  /** When the dishes in Orders must be ordered. null if nothing there has a day */
  deadline: { at: string; reaction: Reaction | null } | null;
  mealBudget: number;
  /** What was chosen in Search, as in its address, and the names to show for it */
  conditions: string;
  only: string[];
  /** An older plan to show instead */
  children: React.ReactNode;
};

/** One message from the app */
function Message({ children, ref }: { children: React.ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={styles.message}>
      <span className={styles.avatar} aria-hidden="true"><Icon name="chat" size={18} /></span>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

/** Ways to answer a message. Tapping the chosen one takes it back */
function Reactions({ of, chosen, disabled, onChoose }: {
  of: Reaction[]; chosen: Reaction | null; disabled: boolean; onChoose: (reaction: Reaction | null) => void;
}) {
  const m = useMessages().inbox;
  return (
    <div className={styles.reactions} role="group" aria-label={m.react}>
      {of.map((reaction) => (
        <button key={reaction} type="button" aria-label={m[reaction]} aria-pressed={chosen === reaction} disabled={disabled}
          onClick={() => onChoose(chosen === reaction ? null : reaction)}><Icon name={reaction} /></button>
      ))}
    </div>
  );
}

/** An inbox in which only the app writes. The user reacts, takes the set or asks for another one. What it follows is set in My page and Search */
export function ChatLog({ set, reaction, past, unread, deadline, mealBudget, conditions, only, children }: Props) {
  const messages = useMessages();
  const m = messages.plan;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const offerIds = set.items.map((item) => item.offerId);
  const ids = set.items.map((item) => item.menuId).join();
  const [seen, setSeen] = useState<{ ids: string; changed: string[] }>({ ids, changed: [] });
  if (seen.ids !== ids) {
    setSeen({ ids, changed: ids.split(",").filter((id) => !seen.ids.split(",").includes(id)) });
  }

  // The newest message starts at the top of the screen, with the earlier ones above it
  const log = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current && newest.current) log.current.scrollTop = newest.current.offsetTop - 8;
  }, [ids]);

  // Opening the inbox reads it. The number on the bar is only a hint, so a failure does not matter
  useEffect(() => {
    // Not in the transition of the buttons, which would disable them
    if (unread > 0) readInbox().catch(() => {});
  }, [unread]);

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

  function run(work: () => Promise<string | null>) {
    startTransition(async () => {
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

  return (
    <div ref={log} className={styles.log}>
      {children || (
        <>
          {past.map(({ key, dishes, total, reaction: was }) => (
            <Message key={key}>
              <div className={styles.past}>
                <span>{m.count(dishes.length)} {messages.yen(total)}</span>
                <div>{dishes.map((dish) => dish.image && <Image key={dish.menuId} src={dish.image} alt={dish.name} width={40} height={30} />)}</div>
                {was && <span role="img" aria-label={messages.inbox[was]}><Icon name={was} size={18} /></span>}
              </div>
            </Message>
          ))}
          {deadline && (
            <Message>
              <div className={styles.block}>
                <Link className={styles.notice} href="/orders"><span>{m.deadline(deadline.at)}</span><Icon name="next" /></Link>
                <Reactions of={["good"]} chosen={deadline.reaction} disabled={pending} onChoose={(next) => run(() => reactToDeadline(next))} />
              </div>
            </Message>
          )}
          <Message ref={newest}>
            <section className={styles.block} aria-label={m.suggestion} aria-busy={pending}>
              <p className={styles.text} role="status">{set.complete ? m.complete : set.items.length > 0 ? m.intro(set.items.length, mealBudget, messages.list(only)) : messages.chat.nothing}</p>
              {set.items.length > 0 && (
                <div className={styles.head}>
                  <h2>{m.suggestion}</h2>
                  <span>{set.adding ? m.rest(set.items.length) : m.count(set.items.length)} <b>{messages.yen(set.total)}</b></span>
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
                  {set.short && (conditions
                    ? <Link className={`chip ${styles.settings}`} href="/chat" replace scroll={false}>{m.fromAll}</Link>
                    : <Link className={`chip ${styles.settings}`} href="/me#preferences">{m.toSettings}</Link>)}
                  {error && <p ref={(shown) => shown?.scrollIntoView({ block: "nearest" })} className="error" role="alert">{error}</p>}
                  {set.items.length > 0 && (
                    <div className={styles.take}>
                      <button type="button" className={`button ${styles.order}`} disabled={pending}
                        onClick={() => run(() => orderSet(offerIds, conditions))}>{m.order(set.items.length)}</button>
                      <div className={styles.answers}>
                        <Reactions of={["good", "bad"]} chosen={reaction} disabled={pending} onChoose={(next) => run(() => reactToSet(next, offerIds, conditions))} />
                        <button type="button" className={styles.another} disabled={pending} onClick={() => run(() => swapSet(offerIds, conditions))}>
                          <Icon name="change" size={18} />{m.another}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </Message>
        </>
      )}
    </div>
  );
}
