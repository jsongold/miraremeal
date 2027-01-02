import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { getChoices, getExcludedNames, getMe } from "@/app/load";
import { HomeBar } from "@/components/home-bar";
import { TopBar } from "@/components/top-bar";
import { addMonths, isOpen, parseMonth } from "@/lib/order-views";
import { jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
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
  const [{ prefs }, { allergens }, excluded, locale, messages, params] = await Promise.all([
    getMe(), getChoices(), getExcludedNames(), getLocale(), getMessages(), searchParams,
  ]);
  const m = messages.orders;
  const now = new Date();
  const today = jstDate(now);
  const month = parseMonth(params.month, today);
  const view = VIEWS.find((id) => id === params.view) ?? "decide";
  const calendar = view === "calendar";

  const { draft, plans, unread } = await read("GET /week", { query: { locale } });
  // Without a week there is nobody yet, so nothing is ordered either
  const { rights, resale, credit } = draft && view !== "decide"
    ? await read("GET /rights", { query: { locale, ...(calendar ? { from: `${month}-01`, until: `${addMonths(month, 1)}-01` } : { from: today }) } })
    : { rights: [], resale: false, credit: 0 };
  const order = calendar && draft?.proposalId ? await read("GET /plans/:id", { params: { id: draft.proposalId }, query: { locale } }) : null;

  const views = (
    <nav className={styles.views} aria-label={m.view}>
      {VIEWS.map((id) => (
        <Link key={id} href={id === "decide" ? "/orders" : `/orders?view=${id}`} aria-current={id === view ? "page" : undefined}>{m.views[id]}</Link>
      ))}
    </nav>
  );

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
        <DecideFooter draft={draft} prefs={prefs} allergens={excluded} m={messages} />
      )}
      <HomeBar current="orders" inOrder={draft?.meals.flatMap((meal) => meal.dishes).length ?? 0} unread={unread} />
    </>
  );
}
