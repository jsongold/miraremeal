import "server-only";
import { getInOrders, NOTHING_PICKED, planWeek, swapWeek } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { isId } from "@/lib/ids";
import {
  countUnread, deadlineKey, doneKey, firstDeadline, getInbox, listNotices, markRead, pastSet, REACTIONS, setKey, setReaction, store,
} from "@/lib/inbox";
import { addPlaced } from "@/lib/order-draft";
import { getTaps, NO_TAPS, saveTaps } from "@/lib/preferences";
import { getPlans } from "@/lib/proposals";
import type { Preferences, User } from "@/lib/types";
import { invalid, Refused, route } from "../route";
import { localeOf } from "../values";
import { pickConditionsOf, startedBy, viewerOf } from "../viewer";

const conditionsIn = (body: Record<string, unknown>) =>
  pickConditionsOf(new URLSearchParams(typeof body.conditions === "string" ? body.conditions : ""));
const setChanged = () => new Refused(409, "setChanged");

async function setNow(userId: string, prefs: Preferences, body: Record<string, unknown>) {
  const only = await conditionsIn(body);
  const [picked, taps] = await Promise.all([getInOrders(userId, prefs, DEFAULT_LOCALE), getTaps(userId)]);
  const { meals } = await planWeek(prefs, taps, picked, DEFAULT_LOCALE, new Date(), only);
  return { only, picked, taps, meals };
}

/** The set of dishes there is now, if it is still the one that was shown (offer IDs of the mains) */
async function shownSet(user: User | null, body: Record<string, unknown>) {
  const { shown } = body;
  if (!Array.isArray(shown)) throw invalid();
  const { userId, prefs } = await startedBy(user);
  const set = await setNow(userId, prefs, body);
  if (set.meals.length === 0 || set.meals.map((meal) => meal.dishes[0]!.id).join() !== shown.join()) throw setChanged();
  return { ...set, userId, prefs };
}

/** What the app has to say, and what the person does with it. conditions are those of Search, as in its address */
export const inboxRoutes = {
  /** The query can have the conditions. plan is the group of an older plan to show instead of the set */
  "GET /inbox": route("visitor", async ({ user, query }) => {
    const { userId, prefs, answered } = await viewerOf(user);
    const locale = localeOf(query);
    const now = new Date();
    const plan = query.get("plan");
    const [only, taps, picked, [asked], { reactions, past }, notices] = await Promise.all([
      pickConditionsOf(query), userId && answered ? getTaps(userId) : NO_TAPS,
      userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
      userId && isId(plan) ? getPlans(userId, [plan], locale) : [],
      userId ? getInbox(userId) : { reactions: new Map<string, null>(), past: [] }, userId ? listNotices(userId, now) : [],
    ]);
    const [{ meals, shipping, missing, wanted }, unread] = await Promise.all([
      planWeek(prefs, taps, picked, locale, now, only), userId ? countUnread(userId, prefs, picked, now) : 0,
    ]);
    const key = wanted === 0 ? doneKey(picked) : meals.length > 0 ? setKey(meals) : null;
    const deadline = firstDeadline(picked, now);
    return {
      /** wanted is how many meals the week still lacks. key is null if there is nothing to react to */
      set: { key, meals, shipping, missing, wanted, reaction: (key && reactions.get(key)) || null },
      past: past.filter((set) => set.key !== key),
      deadline: deadline && { key: deadlineKey(deadline), at: deadline, reaction: reactions.get(deadlineKey(deadline)) ?? null },
      notices, unread, plan: asked ?? null,
    };
  }),
  /** Keeps the set among the earlier ones and passes over its dishes, for another set */
  "POST /inbox/swap": route("visitor", async ({ user, body }) => {
    const { userId, prefs, taps, picked, meals, only } = await shownSet(user, body);
    const swapped = await swapWeek(prefs, taps, picked, new Date(), only);
    if (!swapped) throw new Refused(409, "noOther");
    await store(userId, pastSet(meals));
    await saveTaps(userId, { ...taps, swapped });
  }),
  /** Puts the set in Orders on its days */
  "POST /inbox/order": route("visitor", async ({ user, body }) => {
    const { userId, prefs, meals } = await shownSet(user, body);
    if (await addPlaced(userId, prefs, meals.map(({ date, dishes }) => ({ date, offerIds: dishes.map((d) => d.id) })))) throw setChanged();
  }),
  /** Puts an emoji on a message, or takes it off with null. Only a message that was sent to the person can have one */
  "POST /inbox/reactions": route("visitor", async ({ user, body }) => {
    const { key } = body;
    const reaction = REACTIONS.find((one) => one === body.reaction) ?? null;
    if (typeof key !== "string" || (reaction === null && body.reaction !== null)) throw invalid();
    const { userId, prefs } = await startedBy(user);
    if (await setReaction(userId, key, reaction)) return;
    const { picked, meals } = await setNow(userId, prefs, body);
    const deadline = firstDeadline(picked, new Date());
    if ((deadline && key === deadlineKey(deadline)) || key === doneKey(picked)) await store(userId, { key, reaction });
    else if (meals.length > 0 && key === setKey(meals)) await store(userId, { ...pastSet(meals), reaction });
    else throw setChanged();
  }),
  /** Marks the messages as read. changed tells if any was new */
  "POST /inbox/read": route("visitor", async ({ user }) => {
    const { userId, prefs } = await startedBy(user);
    return { changed: await markRead(userId, prefs, await getInOrders(userId, prefs, DEFAULT_LOCALE)) };
  }),
};
