import Link from "next/link";
import { moveFromDetails, putInCart } from "@/app/chat/actions";
import { isId, parseSlot } from "@/app/chat/ids";
import { CartButton, SaveButton } from "@/components/cards/action-button";
import { DayPicker } from "@/components/cards/day-picker";
import { MealImage } from "@/components/cards/meal-row";
import { previewWeek } from "@/lib/chat";
import { jstDate, jstTime } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers } from "@/lib/offers";
import { sameSlot } from "@/lib/planner";
import { getCurrentPlan, slotsOf } from "@/lib/proposals";
import { getSavedMenuIds } from "@/lib/saved";
import type { Offer } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { saveItem } from "../actions";
import styles from "../items.module.css";
import { loadItem } from "./load-item";

const DAY = 24 * 60 * 60 * 1000;
const EXTRAS_SHOWN = 3;

/** Sides and staples that can be ordered now and received on the same day as the main */
async function findExtras(item: Offer, prefs: Awaited<ReturnType<typeof getViewer>>["prefs"], now: Date): Promise<Offer[]> {
  if (item.role !== "main") return [];
  const until = new Date(item.pickupStart.getTime() + DAY);
  const offers = await findOffers(prefs, { ...prefs, method: "any" }, item.pickupDate, jstDate(until), now, await getLocale());
  const extras = new Map(offers.filter((o) => o.role === "side" || o.role === "staple").map((o) => [o.menuId, o]));
  return [...extras.values()].slice(0, EXTRAS_SHOWN);
}

/** Where the item is in a plan, from the address. Without a plan ID it is the week that is not stored yet */
export type InPlan = { meal?: string | string[]; plan?: string | string[] };

/** The days the item can move to, if the address names a meal of the user's current plan with this item */
async function findDays(offerId: string, { meal, plan: planId = "" }: InPlan, { userId, prefs }: Awaited<ReturnType<typeof getViewer>>) {
  const slot = typeof meal === "string" ? parseSlot(meal) : null;
  if (!slot || typeof planId !== "string") return null;
  const locale = await getLocale();
  const plan = planId === "" ? await previewWeek(prefs, locale) : userId && isId(planId) ? await getCurrentPlan(userId, planId, locale) : null;
  if (!plan?.meals.some((m) => sameSlot(m, slot) && m.dishes.some((d) => d.id === offerId))) return null;
  const slots = slotsOf(plan).map((s) => ({ ...s, dish: plan.meals.find((m) => sameSlot(m, s))?.dishes[0]!.name ?? null }));
  return { planId, slots, current: slots.findIndex((s) => sameSlot(s, slot)) };
}

/** Item details, for the full page and for the sheet over Chat */
export async function ItemDetails({ offerId, inPlan, inChat = false, children }: {
  offerId: string;
  inPlan: InPlan;
  inChat?: boolean;
  /** The way back, shown first */
  children: React.ReactNode;
}) {
  const item = await loadItem(offerId);
  const [viewer, messages] = await Promise.all([getViewer(), getMessages()]);
  const { userId, prefs } = viewer;
  const m = messages.item;
  const now = new Date();
  const [extras, savedMenus, days] = await Promise.all([
    findExtras(item, prefs, now), userId ? getSavedMenuIds(userId) : null, findDays(offerId, inPlan, viewer),
  ]);
  const problem = item.allergens.some((id) => prefs.excludedAllergens.includes(id)) ? m.excluded
    : item.orderDeadline <= now ? m.closed
    : item.remaining <= 0 ? m.soldOut
    : null;
  const span = [messages.dateTime(item.pickupStart), jstTime(item.pickupEnd)] as const;
  const daysLeft = Math.floor((item.consumeBy.getTime() - item.pickupEnd.getTime()) / DAY);
  const rows: [string, string][] = [
    [m.names.allergens, messages.list(item.allergenNames) || m.noAllergens],
    [m.names.effort, m.effort(item)],
    [m.names.storage, m.storages[item.storageId]],
    [m.dateTypes[item.dateType], m.lasts(item.level === 4 ? 0 : daysLeft, messages.dateTime(item.consumeBy))],
    [m.names.receive, item.method === "pickup" ? m.pickupWindow(...span) : m.deliveryWindow(...span)],
    ...(item.method === "delivery" ? [[m.names.shipping, m.fee(messages.yen(item.shippingFee))] as [string, string]] : []),
    [m.names.deadline, m.until(messages.dateTime(item.orderDeadline))],
    [m.names.ingredients, item.ingredients],
    [m.names.seller, item.providerName],
    [m.names.place, item.providerAddress],
  ];
  const nutrients = [
    ["kcal", Math.round(item.kcal), "kcal"], ["protein", item.protein, "g"], ["fat", item.fat, "g"],
    ["carbs", item.carbs, "g"], ["salt", item.salt.toFixed(1), "g"],
  ] as const;

  return (
    <>
      <main className={styles.page}>
        {children}
        <div className={styles.hero}><MealImage src={item.image} width={220} /></div>
        <div>
          <div className={styles.title}><h1>{item.name}</h1><b>{messages.yen(item.price)}</b></div>
          <p className={styles.lead}>{m.summary(item.levelName, item.providerName)}</p>
        </div>
        {days && <DayPicker slots={days.slots} current={days.current} move={moveFromDetails.bind(null, inChat, days.planId)} />}
        {(item.cookingSteps.length > 0 || item.needsCooking) && (
          <section className={styles.section}>
            <h2>{m.steps}</h2>
            <ol className={styles.steps}>{item.cookingSteps.map((step) => <li key={step}>{step}</li>)}</ol>
            {item.needsCooking && <p className={styles.warning}><b>{m.needsCooking}</b>{m.cookThrough}</p>}
          </section>
        )}
        <section className={styles.section}>
          <h2>{m.nutrition}</h2>
          <dl className={styles.nutrition}>
            {nutrients.map(([key, value, unit]) => (
              <div key={key}><dt>{m.nutrients[key]}</dt><dd>{value}<small>{unit}</small></dd></div>
            ))}
          </dl>
          <p className="muted">{m.basis[item.nutritionBasis]}</p>
        </section>
        <dl className={styles.rows}>
          {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
        {extras.length > 0 && (
          <section className={styles.section}>
            <h2>{m.together}</h2>
            <div className={styles.extras}>
              {extras.map((extra) => (
                <Link key={extra.id} href={`/items/${extra.id}`} replace={inChat} scroll={!inChat}>
                  <MealImage src={extra.image} width={80} />{extra.name}<b>{messages.yen(extra.price)}</b>
                </Link>
              ))}
            </div>
          </section>
        )}
        {!problem && <Link className={styles.own} href={`/items/${item.id}/add`}>{m.chooseOwn}</Link>}
        <div className={styles.note}><b>{m.cancelTitle}</b><p className="muted">{m.cancelNote}</p></div>
      </main>
      <footer className={styles.footer}>
        <SaveButton id={item.menuId} saved={savedMenus?.has(item.menuId) ?? false} action={saveItem} />
        {problem ? <p role="status">{problem}</p> : <CartButton offerId={item.id} action={putInCart.bind(null, inChat)} className="button">{m.add}</CartButton>}
      </footer>
    </>
  );
}
