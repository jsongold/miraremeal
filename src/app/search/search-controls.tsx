"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { FOOD_PICTURES } from "@/lib/pictures";
import { FOODS, queryString, type SearchQuery, toggled } from "@/lib/search";
import type { Method } from "@/lib/types";
import styles from "./search.module.css";
import { useReceive, WAYS } from "./use-receive";

/** How to receive and the kinds of food, to change with one tap. The other conditions are in the panel of the bar (see find) */
export function SearchControls({ query: stored, receive, count }: { query: SearchQuery; receive: Method[]; count: number }) {
  const messages = useMessages();
  const m = messages.search;
  const router = useRouter();
  const [query, show] = useOptimistic(stored);
  const { way, choose, saving, error } = useReceive(receive);
  const [pending, startTransition] = useTransition();

  // Other conditions start from the top of the list
  const top = useRef<HTMLDivElement>(null);
  const conditions = `${queryString(stored)} ${receive}`;
  const shown = useRef(conditions);
  useEffect(() => {
    if (shown.current !== conditions) top.current?.closest("main")?.scrollTo(0, 0);
    shown.current = conditions;
  }, [conditions]);

  function change(part: Partial<SearchQuery>) {
    const next = { ...query, ...part };
    startTransition(() => {
      show(next);
      router.replace(`/search${queryString(next)}`, { scroll: false });
    });
  }

  return (
    <div ref={top} aria-busy={pending || saving}>
      <p role="status" className={styles.hidden}>{m.count(count)}</p>
      <div className={styles.ways} role="group" aria-label={m.receive}>
        {WAYS.map(({ way: id, icon }) => (
          <button key={icon} type="button" aria-pressed={way === id} onClick={() => choose(id)}>
            <Icon name={icon} size={22} />{id ? m.methods[id] : m.both}
          </button>
        ))}
        <Link href="/me" aria-label={messages.nav.me}><Icon name="person" size={24} /></Link>
      </div>
      {error && <p className={`error ${styles.problem}`} role="alert">{error}</p>}
      <div className={styles.foods} role="group" aria-label={m.foods}>
        {FOODS.map((kind) => (
          <button key={kind} type="button" aria-pressed={query.kind.includes(kind)} onClick={() => change({ kind: toggled(query.kind, kind) })}>
            <span><Image src={FOOD_PICTURES[kind]} alt="" width={60} height={43} /></span>{messages.kinds[kind]}
          </button>
        ))}
      </div>
    </div>
  );
}
