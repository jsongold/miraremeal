import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { allergensPath } from "@/app/me/allergens/path";
import { PlanCard } from "@/components/cards/plan-card";
import { loadExcludedNames } from "@/app/me/allergens/load";
import { getInOrders, type InOrders, NOTHING_PICKED, planWeek } from "@/lib/chat";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getTaps, NO_TAPS } from "@/lib/preferences";
import { getPlans } from "@/lib/proposals";
import type { Preferences, Taps } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { save } from "./actions";
import styles from "./chat.module.css";
import { ChatScreen, type SetCard } from "./chat-screen";
import { isId } from "./ids";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).chat.title };
}

async function loadSet(
  prefs: Preferences, taps: Taps, picked: InOrders, excluded: string[] | null, now: Date,
): Promise<SetCard> {
  const [locale, m] = await Promise.all([getLocale(), getMessages()]);
  const { meals, shipping, missing, wanted } = await planWeek(prefs, taps, picked, locale, now);
  return {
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

export default async function ChatPage({ searchParams }: PageProps<"/chat">) {
  // Older addresses of the allergen picker and the preferences
  const { ask, change } = await searchParams;
  if (ask !== undefined) redirect(allergensPath(isId(ask) ? `/checkout/${ask}` : undefined));
  if (change === "allergens") redirect(allergensPath());
  if (change !== undefined) redirect(change ? `/me?${new URLSearchParams({ change: String(change) })}` : "/me#preferences");

  const [{ userId, prefs, answered }, locale, m, params] = await Promise.all([getViewer(), getLocale(), getMessages(), searchParams]);
  const now = new Date();
  const [taps, picked, excluded, [asked]] = await Promise.all([
    userId && answered ? getTaps(userId) : NO_TAPS,
    userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
    loadExcludedNames(),
    // A plan from an older link
    userId && isId(params.plan) ? getPlans(userId, [params.plan], locale) : [],
  ]);

  // The first deadline of the order that is still ahead
  const deadline = picked.meals.flatMap((meal) => meal.dishes).map((dish) => dish.orderDeadline)
    .filter((at) => at > now).sort((a, b) => a.getTime() - b.getTime())[0];

  return (
    <ChatScreen
      set={await loadSet(prefs, taps, picked, excluded, now)}
      inOrder={picked.placed.length}
      deadline={deadline ? m.dateTime(deadline) : null}
      mealBudget={prefs.mealBudget}
    >
      {asked && (
        <div className={styles.asked}>
          <PlanCard plan={asked} now={now} save={save} />
          <Link className="chip" href="/chat">{m.plan.toCurrent}</Link>
        </div>
      )}
    </ChatScreen>
  );
}
