import Link from "next/link";
import type { Answer } from "@/api/call";
import { read } from "@/api/page";
import { getChoices, getExcludedNames, getMe } from "@/app/load";
import { PlanCard } from "@/components/cards/plan-card";
import type { Messages } from "@/lib/i18n/messages";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { chatConditions, parseQuery, queryString } from "@/lib/search";
import type { Preferences } from "@/lib/types";
import styles from "./chat.module.css";
import { ChatLog, type SetCard } from "./chat-log";

function toCard({ key, meals, shipping, missing, wanted }: Answer<"GET /inbox">["set"], prefs: Preferences, excluded: string[] | null, m: Messages): SetCard {
  return {
    key,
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
  const [{ prefs }, { levels, budgets, search }, excluded, locale, m] = await Promise.all([
    getMe(), getChoices(), getExcludedNames(), getLocale(), getMessages(),
  ]);
  const only = chatConditions(parseQuery(params, search, budgets));
  const conditions = queryString(only);
  // plan is in older links
  const { set, past, deadline, notices, unread, plan } = await read("GET /inbox", {
    query: { ...Object.fromEntries(new URLSearchParams(conditions)), ...(isId(params.plan) && { plan: params.plan }), locale },
  });
  return (
    <ChatLog
      set={toCard(set, prefs, excluded, m)}
      reaction={set.reaction}
      past={past}
      unread={unread}
      deadline={deadline && { ...deadline, at: m.dateTime(deadline.at) }}
      notices={notices.map(({ key, kind, rightId, data }) => ({
        key, href: kind === "pickup" ? `/orders/pickup/${rightId}` : "/orders?view=ordered",
        text: kind === "pickup" ? m.inbox.notices.pickup(data, m.orders.window(new Date(data.start!), new Date(data.end!))) : m.inbox.notices[kind](data),
      }))}
      mealBudget={only.price ?? prefs.mealBudget}
      conditions={conditions}
      only={[...only.kind.map((kind) => m.kinds[kind]), ...levels.filter(({ id }) => only.level.includes(id)).map(({ name }) => name)]}
    >
      {plan && (
        <div className={styles.asked}>
          <PlanCard plan={plan} now={new Date()} />
          <Link className="chip" href="/chat" replace>{m.plan.toCurrent}</Link>
        </div>
      )}
    </ChatLog>
  );
}
