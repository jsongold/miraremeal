import Link from "next/link";
import { loadExcludedNames } from "@/app/me/allergens/load";
import { PlanCard } from "@/components/cards/plan-card";
import { getInOrders, type InOrders, NOTHING_PICKED, planWeek } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { countUnread, deadlineKey, doneKey, firstDeadline, getInbox, listNotices, setKey } from "@/lib/inbox";
import { getTaps, NO_TAPS } from "@/lib/preferences";
import { listLevels } from "@/lib/offers";
import { getPlans } from "@/lib/proposals";
import { queryString, type SearchQuery } from "@/lib/search";
import type { Preferences, Taps } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { save } from "./actions";
import styles from "./chat.module.css";
import { ChatLog, type SetCard } from "./chat-log";
import { isId } from "./ids";
import { readConditions } from "./read-conditions";

async function loadSet(
  prefs: Preferences, taps: Taps, picked: InOrders, excluded: string[] | null, only: SearchQuery, now: Date,
): Promise<SetCard> {
  const [locale, m] = await Promise.all([getLocale(), getMessages()]);
  const { meals, shipping, missing, wanted } = await planWeek(prefs, taps, picked, locale, now, only);
  return {
    key: wanted === 0 ? doneKey(picked) : meals.length > 0 ? setKey(meals) : null,
    items: meals.map(({ price, dishes: [main, ...rest] }) => ({
      offerId: main!.id, menuId: main!.menuId, name: main!.name, image: main!.image, price,
      extras: rest.map(({ id, name }) => ({ id, name })),
    })),
    total: meals.reduce((sum, meal) => sum + meal.price, 0),
    adding: wanted < prefs.days.length,
    complete: wanted === 0,
    short: missing > 0,
    allergens: m.plan.leftOut(excluded),
    notes: [
      ...(missing > 0 && meals.length > 0 ? [m.plan.missing(missing)] : []),
      ...(meals.length > 0 ? [m.plan.shipping(shipping)] : []),
      ...(wanted > 0 && prefs.receive.length === 1 ? [m.plan.onlyWay(m.search.methods[prefs.receive[0]!])] : []),
    ],
  };
}

/** What the app has to say: the set it picks, and the deadline of the order */
export async function Chat({ params }: { params: Record<string, string | string[] | undefined> }) {
  const [{ userId, prefs, answered }, locale, m, only] = await Promise.all([getViewer(), getLocale(), getMessages(), readConditions(params)]);
  const now = new Date();
  const [taps, picked, excluded, levels, [asked]] = await Promise.all([
    userId && answered ? getTaps(userId) : NO_TAPS,
    userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
    loadExcludedNames(), listLevels(locale),
    // A plan from an older link
    userId && isId(params.plan) ? getPlans(userId, [params.plan], locale) : [],
  ]);

  const deadline = firstDeadline(picked, now);
  const { reactions, past } = userId ? await getInbox(userId) : { reactions: new Map(), past: [] };
  const notices = userId ? await listNotices(userId, now) : [];
  const set = await loadSet(prefs, taps, picked, excluded, only, now);
  return (
    <ChatLog
      set={set}
      reaction={(set.key && reactions.get(set.key)) || null}
      past={past.filter(({ key }) => key !== set.key)}
      unread={userId ? await countUnread(userId, prefs, picked, now) : 0}
      deadline={deadline && { key: deadlineKey(deadline), at: m.dateTime(deadline), reaction: reactions.get(deadlineKey(deadline)) ?? null }}
      notices={notices.map(({ key, kind, rightId, data }) => ({
        key, href: kind === "pickup" ? `/orders/pickup/${rightId}` : "/orders?view=ordered",
        text: kind === "pickup" ? m.inbox.notices.pickup(data, m.orders.window(new Date(data.start!), new Date(data.end!))) : m.inbox.notices[kind](data),
      }))}
      mealBudget={only.price ?? prefs.mealBudget}
      conditions={queryString(only)}
      only={[...only.kind.map((kind) => m.kinds[kind]), ...levels.filter(({ id }) => only.level.includes(id)).map(({ name }) => name)]}
    >
      {asked && (
        <div className={styles.asked}>
          <PlanCard plan={asked} now={now} save={save} />
          <Link className="chip" href="/chat" replace>{m.plan.toCurrent}</Link>
        </div>
      )}
    </ChatLog>
  );
}
