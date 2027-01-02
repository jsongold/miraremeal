import "server-only";
import { getAddress } from "@/lib/addresses";
import { isDevLogin } from "@/lib/auth";
import { getInOrders, NOTHING_PICKED, recommendDishes, toInOrders } from "@/lib/chat";
import { reviewPlan } from "@/lib/checkout";
import { addDays, jstDate } from "@/lib/dates";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { isId, parseDate } from "@/lib/ids";
import { countUnread } from "@/lib/inbox";
import { findOffers, findOutOfArea, getOfferDetails, getShopPlaces } from "@/lib/offers";
import { addPlaced, type DraftFailure, fillWeek, getDraft, moveDay, placeDish, repriceDraft, setWeek, takeOff, undo } from "@/lib/order-draft";
import { getRights } from "@/lib/orders";
import { gateway } from "@/lib/payments/gateway";
import { isMeal, misfitOf } from "@/lib/planner";
import { getPreferences, getTaps } from "@/lib/preferences";
import { findReplacements, getCurrentPlan, getMealEditor, getNewestId, getSavedPlans, removeMeal, replaceMeal, repricePlan, type ReviseFailure, savePlan } from "@/lib/proposals";
import { needsRegistration } from "@/lib/registration";
import { closeListings, getCredit } from "@/lib/resale";
import { getLikes, setLike } from "@/lib/saved";
import { queryString, searchDates, searchOffers } from "@/lib/search";
import { getCheckoutSettings, getSearchSettings, getStrategies, isResaleOn } from "@/lib/settings";
import type { DateString, Offer, Preferences, User } from "@/lib/types";
import { invalid, notFound, Refused, route } from "../route";
import { id, localeOf } from "../values";
import { conditionsOf, startedBy, viewerOf } from "../viewer";

const EXTRAS_SHOWN = 3;

const day = (value: unknown): DateString => { const date = parseDate(value); if (!date) throw invalid(); return date; };
const yesNo = (value: unknown): boolean => { if (typeof value !== "boolean") throw invalid(); return value; };
function done(failure: DraftFailure | ReviseFailure | null | void): void {
  if (failure) throw new Refused(409, failure);
}

async function needsSignup(user: User | null, moment: "save"): Promise<void> {
  if (!user?.email && needsRegistration((await getStrategies()).registration, moment)) throw new Refused(401, "login");
}

/** Someone who already has a week or a plan to change */
async function ownerOf(user: User | null): Promise<{ userId: string; prefs: Preferences }> {
  const { userId, prefs } = await viewerOf(user);
  if (!userId) throw new Refused(409, "stale");
  return { userId, prefs };
}

/** Sides and staples that can be ordered now and received on the same day as the main */
async function findExtras(item: Offer, prefs: Preferences, now: Date, locale: Parameters<typeof findOffers>[5]): Promise<Offer[]> {
  if (item.role !== "main") return [];
  const offers = await findOffers(prefs, prefs, item.pickupDate, addDays(jstDate(item.pickupStart), 1), now, locale);
  const extras = new Map(offers.filter((o) => o.role === "side" || o.role === "staple").map((o) => [o.menuId, o]));
  return [...extras.values()].slice(0, EXTRAS_SHOWN);
}

/** Finding dishes, and putting a week together */
export const buyerRoutes = {
  /** For the bar at the bottom: how many dishes and meals the week has, and how many messages are new */
  "GET /status": route("visitor", async ({ user }) => {
    const { userId, prefs } = await viewerOf(user);
    const now = new Date();
    const picked = userId ? await getInOrders(userId, prefs, DEFAULT_LOCALE, now) : NOTHING_PICKED;
    return { dishes: picked.placed.length, meals: picked.meals.length, unread: userId ? await countUnread(userId, prefs, picked, now) : 0 };
  }),
  /**
   * Dishes that can be ordered now, for the conditions in the query. likes are menu IDs.
   * Without conditions there is also what can be picked up, with the place of the shop, and with recommend=1 the best ones first, as menu IDs.
   */
  "GET /dishes": route("visitor", async ({ user, query }) => {
    const { userId, prefs } = await viewerOf(user);
    const [only, settings] = await Promise.all([conditionsOf(query), getSearchSettings()]);
    const locale = localeOf(query);
    const now = new Date();
    const dates = searchDates(jstDate(now), settings);
    const all = queryString(only) === "";
    const recommend = async () =>
      recommendDishes(prefs, userId ? await getInOrders(userId, prefs, locale, now) : NOTHING_PICKED, locale, now);
    const [offers, places, likes, recommended] = await Promise.all([
      // Items delivered earlier can still be eaten, so look at receiving days from a week before
      findOffers(prefs, { maxEffort: only.effort ?? "cook" }, addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
      all ? getShopPlaces(prefs.areaId) : null, userId ? getLikes(userId) : ([] as string[]), all && query.get("recommend") === "1" ? recommend() : [],
    ]);
    const nearby = places ? searchOffers(only, offers.filter((offer) => offer.method === "pickup"), dates).flatMap((offer) => {
      const shop = places.get(offer.providerId);
      return shop ? [{ offer, shop }] : [];
    }) : [];
    return { offers: searchOffers(only, offers, dates), nearby, likes, recommended };
  }),
  /** problem is why it cannot be ordered */
  "GET /items/:id": route("visitor", async ({ user, params, query }) => {
    const locale = localeOf(query);
    const [{ userId, prefs }, item] = await Promise.all([viewerOf(user), getOfferDetails(id(params.id), locale)]);
    if (!item) throw notFound();
    const now = new Date();
    const [extras, likes] = await Promise.all([findExtras(item, prefs, now, locale), userId ? getLikes(userId) : ([] as string[])]);
    const misfit = misfitOf(item, prefs);
    const problem = misfit && misfit !== "receive" ? misfit : item.orderDeadline <= now ? "closed" as const : item.remaining <= 0 ? "soldOut" as const : null;
    return { item, extras, liked: likes.includes(item.menuId), problem };
  }),
  /** Likes a dish or takes the like back. id is the menu */
  "POST /likes/:id": route("visitor", async ({ user, params, body }) => {
    const [menuId, liked] = [id(params.id), yesNo(body.liked)];
    await viewerOf(user);
    if (liked) await needsSignup(user, "save");
    if (!user && !liked) return;
    const { userId } = user ? { userId: user.id } : await startedBy(user);
    if (!(await setLike(userId, menuId, liked))) throw notFound();
  }),

  /** The week being put together. draft is null for someone who has not started */
  "GET /week": route("visitor", async ({ user, query }) => {
    const { userId, prefs } = await viewerOf(user);
    if (!userId) return { draft: null, plans: [], unread: 0 };
    const locale = localeOf(query);
    const now = new Date();
    const [draft, plans] = await Promise.all([getDraft(userId, prefs, locale, now), getSavedPlans(userId, locale)]);
    return { draft, plans, unread: await countUnread(userId, prefs, toInOrders(draft), now) };
  }),
  "POST /week/place": route("visitor", async ({ user, body }) => {
    const { userId, prefs } = await ownerOf(user);
    done(await placeDish(userId, prefs, id(body.menuId), day(body.date)));
  }),
  "POST /week/move": route("visitor", async ({ user, body }) => {
    const { userId, prefs } = await ownerOf(user);
    done(await moveDay(userId, prefs, day(body.from), day(body.to)));
  }),
  /** Empties a day, or takes one of a dish from it */
  "POST /week/remove": route("visitor", async ({ user, body }) => {
    const { userId } = await ownerOf(user);
    done(await takeOff(userId, day(body.date), body.menuId === null ? undefined : id(body.menuId)));
  }),
  /** Puts liked dishes on the empty days */
  "POST /week/fill": route("visitor", async ({ user }) => {
    const { userId, prefs } = await ownerOf(user);
    done(await fillWeek(userId, prefs));
  }),
  "POST /week/undo": route("visitor", async ({ user }) => {
    const { userId, prefs } = await ownerOf(user);
    done(await undo(userId, prefs));
  }),
  "POST /week/start": route("visitor", async ({ user, body }) => {
    const { userId, prefs } = await ownerOf(user);
    done(await setWeek(userId, prefs, day(body.weekStart)));
  }),
  /** Puts the meals of a saved plan in the week. The plan is then no longer saved, because its dishes are in one place */
  "POST /week/plans/:id": route("visitor", async ({ user, params }) => {
    const { userId, prefs } = await ownerOf(user);
    const plan = await getCurrentPlan(userId, id(params.id), DEFAULT_LOCALE);
    if (!plan) throw new Refused(409, "stale");
    done(await addPlaced(userId, prefs, plan.meals.map(({ date, dishes }) => ({ date, offerIds: dishes.map((dish) => dish.id) }))));
    await savePlan(userId, plan.proposalId, false);
  }),

  /** The newest version of a plan. null if the person has no such plan */
  "GET /plans/:id": route("visitor", async ({ user, params, query }) =>
    user && getCurrentPlan(user.id, id(params.id), localeOf(query))),
  /**
   * Everything to check before paying, for the newest version, which planId names.
   * stop is what has to be done first. wrong are the meals that cannot be ordered, with what could take their place.
   */
  "GET /plans/:id/review": route("visitor", async ({ user, params, query }) => {
    const opened = id(params.id);
    const planId = (user && (await getNewestId(user.id, opened))) ?? opened;
    // Ordering needs signup in every setting
    if (!user?.email) return { planId, stop: "login" as const };
    const locale = localeOf(query);
    const now = new Date();
    const [plan, prefs, taps] = await Promise.all([getCurrentPlan(user.id, planId, locale), getPreferences(user.id), getTaps(user.id)]);
    if (!plan) return { planId, stop: "stale" as const };
    // The allergens are always answered before the review, even when nothing is left out
    if (!taps.allergensAnswered) return { planId, stop: "allergens" as const };
    if (!prefs) return { planId, stop: "noPreferences" as const };
    const [outOfArea, rights, address, { creditDays }, resale] = await Promise.all([
      findOutOfArea(plan.meals.flatMap((meal) => meal.dishes.map((d) => d.id)), prefs.areaId),
      getRights(user.id, jstDate(now), null, locale), getAddress(user.id), getCheckoutSettings(), isResaleOn(),
    ]);
    const review = reviewPlan(plan, { ...prefs, outOfArea, rights, now });
    // A day with more dishes than a meal is changed in the week
    const wrong = plan.meals.filter((meal) => isMeal(meal.dishes) &&
      review.groups.some((g) => g.lines.some((l) => l.problem !== null && l.date === meal.date))).map(({ date }) => date);
    const found = await findReplacements(prefs, plan, wrong, locale, now);
    const { isMock } = gateway();
    return {
      planId, stop: null, plan, review, wrong: wrong.map((date) => ({ date, other: found.find((meal) => meal.date === date) ?? null })),
      address, creditDays, resale, isMock, canChoose: isMock && isDevLogin(),
    };
  }),
  "POST /plans/:id/saved": route("visitor", async ({ user, params, body }) => {
    const [planId, saved] = [id(params.id), yesNo(body.saved)];
    const { userId } = await ownerOf(user);
    if (saved) await needsSignup(user, "save");
    done(await savePlan(userId, planId, saved));
  }),
  /** Makes a new version with the current prices and dishes */
  "POST /plans/:id/reprice": route("member", async ({ user, params }) => {
    const planId = id(params.id);
    const plan = await getCurrentPlan(user.id, planId, DEFAULT_LOCALE);
    // In the week, dishes that are gone go back to those without a day
    if (plan?.conditions.draft) done(await repriceDraft(user.id));
    else if (!(await repricePlan(user.id, planId))) throw new Refused(409, "stale");
  }),
  /** What a meal can be changed to. null if there is a newer version of the plan, or no such meal */
  "GET /plans/:id/meals/:date": route("visitor", async ({ user, params, query }) => {
    const [planId, date] = [id(params.id), day(params.date)];
    const prefs = user && (await getPreferences(user.id));
    return prefs && getMealEditor(user.id, prefs, planId, date, localeOf(query));
  }),
  /** Replaces a meal with the chosen dishes, or removes it if offerIds is null */
  "POST /plans/:id/meals/:date": route("user", async ({ user, params, body: { offerIds } }) => {
    const [planId, date] = [id(params.id), day(params.date)];
    if (offerIds !== null && !(Array.isArray(offerIds) && offerIds.length <= 3 && offerIds.every(isId))) throw invalid();
    const prefs = await getPreferences(user.id);
    if (!prefs) throw new Refused(409, "noPreferences");
    done(await (offerIds ? replaceMeal(user.id, prefs, planId, date, offerIds) : removeMeal(user.id, planId, date)));
  }),

  /** Dishes that were ordered, to eat from a day on and before another one if it is given */
  "GET /rights": route("user", async ({ user, query }) => {
    // Dishes that nobody bought in time go back to their holders before they are shown
    await closeListings();
    const until = query.get("until");
    const [rights, resale, credit] = await Promise.all([
      getRights(user.id, day(query.get("from")), until === null ? null : day(until), localeOf(query)), isResaleOn(), getCredit(user.id),
    ]);
    return { rights, resale, credit };
  }),
};
