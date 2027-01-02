import type { Metadata } from "next";
import Link from "next/link";
import { HomeBar } from "@/components/home-bar";
import { TopBar } from "@/components/top-bar";
import { addMonths, isOpen, parseMonth } from "@/lib/order-views";
import { toInOrders } from "@/lib/chat";
import { jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { countUnread } from "@/lib/inbox";
import { getRights } from "@/lib/orders";
import { getDraft } from "@/lib/order-draft";
import { getTaps, listAllergens } from "@/lib/preferences";
import { getCurrentPlan, getSavedPlans } from "@/lib/proposals";
import { closeListings, getCredit } from "@/lib/resale";
import { isResaleOn } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { CalendarView } from "./calendar-view";
import { OrderedView } from "./ordered-view";
import { DecideFooter, DecideView, isStarted } from "./decide-view";
import styles from "./orders.module.css";

/** Older links open the first one with ?view=saved, and so does anything unknown */
const VIEWS = ["decide", "ordered", "calendar"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).orders.title };
}

/** Choosing days for what is picked, what is ordered, and a calendar of both */
export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const [{ userId, prefs }, locale, messages, params] = await Promise.all([
    getViewer(), getLocale(), getMessages(), searchParams,
  ]);
  const m = messages.orders;
  const now = new Date();
  const today = jstDate(now);
  const month = parseMonth(params.month, today);
  const view = VIEWS.find((id) => id === params.view) ?? "decide";
  const calendar = view === "calendar";

  const ordered = view === "ordered" && userId !== null;
  // Dishes that nobody bought in time go back to their holders before they are shown
  if (ordered) await closeListings(now);
  const [resale, credit] = ordered ? await Promise.all([isResaleOn(), getCredit(userId)]) : [false, 0];
  const [rights, plans, draft, taps, allergens] = userId === null ? [[], [], null, null, []] : await Promise.all([
    calendar ? getRights(userId, `${month}-01`, `${addMonths(month, 1)}-01`, locale)
      : view === "ordered" ? getRights(userId, today, null, locale) : [],
    getSavedPlans(userId, locale), getDraft(userId, prefs, locale, now), getTaps(userId), listAllergens(locale),
  ]);
  const order = calendar && userId && draft?.proposalId ? await getCurrentPlan(userId, draft.proposalId, locale) : null;
  const excluded = allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name);

  const views = (
    <nav className={styles.views} aria-label={m.view}>
      {VIEWS.map((id) => (
        <Link key={id} href={id === "decide" ? "/orders" : `/orders?view=${id}`} aria-current={id === view ? "page" : undefined}>{m.views[id]}</Link>
      ))}
    </nav>
  );

  const unread = userId ? await countUnread(userId, prefs, toInOrders(draft), now) : 0;
  return (
    <>
      <h1 className={styles.hidden}>{m.title}</h1>
      <TopBar>{views}</TopBar>
      {view === "decide" ? <DecideView draft={draft} plans={plans} prefs={prefs} allergens={allergens} m={messages} /> : (
      <main className={styles.page}>
        {view === "ordered" && <OrderedView rights={rights.filter(isOpen)} receiving={params.by === "receive"} resale={resale} credit={credit} m={messages} />}
        {view === "calendar" && (
          <CalendarView month={month} day={typeof params.day === "string" ? params.day : null} today={today} now={now}
            rights={rights} plans={order ? [order, ...plans] : plans} m={messages} />
        )}
      </main>
      )}
      {view === "decide" && isStarted(draft) && (
        <DecideFooter draft={draft} prefs={prefs} allergens={taps?.allergensAnswered ? excluded : null} m={messages} />
      )}
      <HomeBar current="orders" inOrder={draft?.meals.flatMap((meal) => meal.dishes).length ?? 0} unread={unread} />
    </>
  );
}
