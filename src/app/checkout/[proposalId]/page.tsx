import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { allergensPath } from "@/app/me/allergens/path";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { getAddress } from "@/lib/addresses";
import { getUser, isDevLogin } from "@/lib/auth";
import { type Review, reviewPlan } from "@/lib/checkout";
import { jstDate } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOutOfArea } from "@/lib/offers";
import { getRights } from "@/lib/orders";
import { gateway } from "@/lib/payments/gateway";
import { getPreferences, getTaps, listAllergens } from "@/lib/preferences";
import { isMeal } from "@/lib/planner";
import { findReplacements, getCurrentPlan, getNewestId } from "@/lib/proposals";
import { getCheckoutSettings, isResaleOn } from "@/lib/settings";
import { pay } from "../pay-actions";
import { PayButton } from "../pay-button";
import { ReplaceButton } from "../replace-button";
import { RepriceButton } from "../reprice-button";
import styles from "../checkout.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).checkout.title };
}

function Groups({ review, names, m }: { review: Review; names: Map<string, string>; m: Messages }) {
  return review.groups.map((group) => (
    <section key={group.key} className="card">
      <div className={styles.head}>
        <h2>{m.checkout.seller(group.providerName)}</h2>
        <p className="muted">{m.checkout.receive(group.method, m.orders.window(group.start, group.end))}</p>
      </div>
      <ul className={styles.rows}>
        {group.lines.map(({ date, dish, problem }, i) => (
          <li key={i}>
            <MealImage src={dish.image} width={64} />
            <div className={styles.text}>
              <Link href={`/items/${dish.id}`}>{dish.name}</Link>
              <div className="muted">
                <p>{m.orders.eatAt(date)}</p>
                <p>{m.item.work(dish)}</p>
                <p>{m.checkout.allergens(m.list(dish.allergens.map((id) => names.get(id) ?? id)))}</p>
                <p>{m.orders.consumeBy(m.dateTime(dish.consumeBy))}</p>
              </div>
              {problem && (
                <p className={styles.warning}>
                  {problem === "day" ? m.checkout.wrongDay(date, dish) : m.checkout.problems[problem]}
                </p>
              )}
            </div>
            <b>{m.yen(dish.price)}</b>
          </li>
        ))}
      </ul>
      {group.method === "delivery" && (
        <div className={styles.fee}><span>{m.cards.shipping}</span><span>{m.yen(group.shipping)}</span></div>
      )}
    </section>
  ));
}

/** Order review */
export default async function CheckoutPage({ params }: PageProps<"/checkout/[proposalId]">) {
  const { proposalId: opened } = await params;
  if (!isId(opened)) notFound();
  const [user, locale, m] = await Promise.all([getUser(), getLocale(), getMessages()]);
  // A replaced meal makes a new version. The address keeps the one that was opened, and shows the newest
  const proposalId = (user && (await getNewestId(user.id, opened))) ?? opened;
  // Ordering needs signup in every setting
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  const now = new Date();
  const [plan, prefs] = await Promise.all([getCurrentPlan(user.id, proposalId, locale), getPreferences(user.id)]);
  const back = (href: string) => (
    <header className={styles.top}>
      <Link href={href} aria-label={m.checkout.back}><Icon name="back" /></Link><h1>{m.checkout.title}</h1>
      {plan && <span>{m.checkout.count(plan.meals.flatMap((meal) => meal.dishes).length)}</span>}
    </header>
  );
  // The allergens are always answered before the review, even when nothing is left out
  if (plan && !(await getTaps(user.id)).allergensAnswered) redirect(allergensPath(`/checkout/${proposalId}`));
  // Without preferences the allergens cannot be checked, so stop here
  if (!plan || !prefs) {
    return (
      <>
        {back("/orders")}
        <main className={styles.page}>
          <p>{plan ? m.checkout.noPreferences : m.checkout.stale}</p>
          <Link className="button" href="/orders">{m.checkout.toOrders}</Link>
        </main>
      </>
    );
  }

  const offerIds = plan.meals.flatMap((meal) => meal.dishes.map((d) => d.id));
  const [outOfArea, rights, address, allergens, { creditDays }, resale] = await Promise.all([
    findOutOfArea(offerIds, prefs.areaId), getRights(user.id, jstDate(now), null, locale), getAddress(user.id),
    listAllergens(locale), getCheckoutSettings(), isResaleOn(),
  ]);
  const review = reviewPlan(plan, { ...prefs, outOfArea, rights, now });
  // A day with more dishes than a meal is changed in Orders
  const wrong = plan.meals.filter((meal) => isMeal(meal.dishes) &&
    review.groups.some((g) => g.lines.some((l) => l.problem !== null && l.date === meal.date)));
  const replacements = await findReplacements(prefs, plan, wrong.map((meal) => meal.date), locale, now);
  const names = new Map(allergens.map(({ id, name }) => [id, name]));
  const from = plan.conditions.draft ? "/orders" : `/chat#${plan.groupId}`;
  const status = review.blocked || plan.meals.length === 0 ? "blocked"
    : review.changed ? "changed"
    : review.needsAddress && !address ? "address"
    : "ready";

  return (
    <>
      {back(from)}
      <main className={styles.page}>
        {status === "blocked" && <p className={styles.warning} role="status">{m.checkout.blocked}</p>}
        {wrong.length > 0 && (
          <section className="card">
            <h2 className={styles.head}>{m.checkout.replacements}</h2>
            <ul className={styles.rows}>
              {wrong.map(({ date }) => {
                const other = replacements.find((r) => r.date === date);
                const name = other ? m.list(other.dishes.map((d) => d.name)) : "";
                return (
                  <li key={date} className={styles.replacement}>
                    <div className={styles.text}>
                      <p className="muted">{m.orders.eatAt(date)}</p>
                      {other ? <p><b>{name}</b> {m.yen(other.price)}</p> : <p>{m.checkout.noReplacement}</p>}
                    </div>
                    {other && <ReplaceButton proposalId={proposalId} date={date} offerIds={other.dishes.map((d) => d.id)} name={name} />}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {review.changed && (
          <div className={styles.warning} role="status">
            {plan.gone > 0 && <p>{m.checkout.gone(plan.gone)}</p>}
            <p>{m.checkout.changed(m.yen(review.proposedTotal), m.yen(review.total))}</p>
          </div>
        )}
        {review.duplicates.map((date) => (
          <p key={date} className={styles.warning}>{m.checkout.duplicate(date)}</p>
        ))}
        <Groups review={review} names={names} m={m} />
        {review.needsAddress && (
          <section className="card">
            <div className={styles.head}>
              <h2>{m.address.title}</h2>
              <Link className="chip" href={`/me/address?plan=${proposalId}`}>{address ? m.address.change : m.address.enter}</Link>
            </div>
            {address
              ? <address className={styles.address}>{m.address.lines(address).map((line) => <span key={line}>{line}</span>)}</address>
              : <p className={styles.address}>{m.address.missing}</p>}
          </section>
        )}
        <dl className={styles.totals}>
          <div><dt>{m.checkout.subtotal}</dt><dd>{m.yen(review.subtotal)}</dd></div>
          <div><dt>{m.cards.shipping}</dt><dd>{m.yen(review.shipping)}</dd></div>
          <div><dt>{m.checkout.total}</dt><dd>{m.yen(review.total)}</dd></div>
        </dl>
        <div className="muted">
          {review.deadline && <p>{m.checkout.orderBy(m.dateTime(review.deadline))}</p>}
          <p>{m.checkout.payWhen}</p>
        </div>
        <div className={styles.terms}><b>{m.checkout.noCancel}</b>{resale && <p className="muted">{m.checkout.resale(creditDays)}</p>}<p className="muted">{m.checkout.expires}</p></div>
      </main>
      <footer className={styles.footer}>
        {status === "blocked" && <Link className="button" href={from}>{m.checkout.fix}</Link>}
        {status === "changed" && <RepriceButton proposalId={proposalId} />}
        {status === "address" && <Link className="button" href={`/me/address?plan=${proposalId}`}>{m.address.enter}</Link>}
        {status === "ready" && (
          <PayButton action={pay.bind(null, proposalId, review.total)} label={m.checkout.pay(m.yen(review.total))}
            isMock={gateway().isMock} canChoose={gateway().isMock && isDevLogin()} />
        )}
      </footer>
    </>
  );
}
