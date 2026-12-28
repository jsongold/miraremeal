import type { Metadata } from "next";
import Link from "next/link";
import { TabBar } from "@/components/tab-bar";
import { addMonths, IDEA_SORTS, isOpen, parseMonth } from "@/lib/order-views";
import { jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getRights } from "@/lib/orders";
import { getSavedPlans } from "@/lib/proposals";
import { getSavedItems } from "@/lib/saved";
import { getViewer } from "@/lib/viewer";
import { CalendarView } from "./calendar-view";
import { OrderedView } from "./ordered-view";
import styles from "./orders.module.css";
import { SavedView } from "./saved-view";

const VIEWS = ["ordered", "saved", "calendar"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).orders.title };
}

/** Ordered, saved and calendar */
export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const [{ userId, prefs }, locale, messages, params] = await Promise.all([
    getViewer(), getLocale(), getMessages(), searchParams,
  ]);
  const m = messages.orders;
  const now = new Date();
  const today = jstDate(now);
  const month = parseMonth(params.month, today);
  const chosen = VIEWS.find((view) => view === params.view);
  const calendar = chosen === "calendar";

  const [rights, plans] = userId === null ? [[], []] : await Promise.all([
    calendar ? getRights(userId, `${month}-01`, `${addMonths(month, 1)}-01`, locale) : getRights(userId, today, null, locale),
    getSavedPlans(userId, locale),
  ]);
  const open = rights.filter(isOpen);
  // If none is chosen, show ordered meals when there are any, or else saved ones
  const view = chosen ?? (open.length > 0 ? "ordered" : "saved");

  return (
    <>
      <main className={styles.page}>
        <h1>{m.title}</h1>
        <nav className={styles.views} aria-label={m.view}>
          {VIEWS.map((id) => (
            <Link key={id} href={`/orders?view=${id}`} aria-current={id === view ? "page" : undefined}>{m.views[id]}</Link>
          ))}
        </nav>
        {view === "ordered" && <OrderedView rights={open} receiving={params.by === "receive"} m={messages} />}
        {view === "saved" && (
          <SavedView plans={plans} items={userId ? await getSavedItems(userId, prefs, locale, now) : []}
            sort={IDEA_SORTS.find((sort) => sort === params.sort) ?? "deadline"} excludedAllergens={prefs.excludedAllergens} now={now} m={messages} />
        )}
        {view === "calendar" && (
          <CalendarView month={month} day={typeof params.day === "string" ? params.day : null} today={today} now={now}
            rights={rights} plans={plans} m={messages} />
        )}
      </main>
      <TabBar current="orders" />
    </>
  );
}
