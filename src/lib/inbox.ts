import "server-only";
import type { TransactionSql } from "postgres";
import { countMissing, firstWeek, type InOrders } from "./chat";
import { db } from "./db";
import type { PlanMeal, Preferences } from "./types";

// What the app sends. A message comes from the state of the week, so only what the person did with it is stored:
// that it was read, a reaction, and the earlier sets of dishes. They are rows of chat_messages with a key in the payload.

export const REACTIONS = ["good", "love", "yum", "hmm", "bad"] as const;
export type Reaction = (typeof REACTIONS)[number];
/** An earlier set of dishes, as it was shown */
export type PastSet = { key: string; dishes: { menuId: string; name: string; image: string | null }[]; total: number; reaction?: Reaction | null };
type Stored = { key: string; reaction?: Reaction | null } & Partial<PastSet>;

const MAX_PAST = 5;

/** The first deadline of the order that is still ahead */
export const firstDeadline = ({ meals }: InOrders, now: Date): Date | null =>
  meals.flatMap((meal) => meal.dishes).map((dish) => dish.orderDeadline).filter((at) => at > now).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

export const deadlineKey = (at: Date) => `deadline:${at.toISOString()}`;
/** The week has all its meals */
export const doneKey = ({ weekStart }: InOrders) => `done:${weekStart}`;
export const setKey = (meals: PlanMeal[]) => `set:${meals.map((meal) => meal.dishes[0]!.menuId).join()}`;
export const pastSet = (meals: PlanMeal[]): PastSet => ({
  key: setKey(meals), total: meals.reduce((sum, meal) => sum + meal.price, 0),
  dishes: meals.map(({ dishes: [main] }) => ({ menuId: main!.menuId, name: main!.name, image: main!.image })),
});

/** The messages there are now: a set of dishes for a week with free days, and a deadline */
function currentKeys(prefs: Preferences, picked: InOrders, now: Date): string[] {
  const deadline = firstDeadline(picked, now);
  return [
    ...(countMissing(prefs, picked) > 0 ? [`week:${picked.weekStart ?? firstWeek(now)}`] : []), ...(deadline ? [deadlineKey(deadline)] : []),
  ];
}

/** A message about one dish. Reminders come from what is to be picked up today or tomorrow, the others are stored when they happen */
export type Notice = { key: string; kind: "pickup" | NoticeKind; rightId: string | null; data: Record<string, string>; at: Date };
export type NoticeKind = "changed" | "refunded" | "sold" | "unsold";

const MAX_NOTICES = 10;
export async function listNotices(userId: string, now = new Date()): Promise<Notice[]> {
  return db()<Notice[]>`
    select * from (
      select 'pickup:' || r.id as key, 'pickup' as kind, r.id as right_id, jsonb_build_object('name', r.item ->> 'name',
        'start', r.item ->> 'pickupStart', 'end', r.item ->> 'pickupEnd', 'provider', r.item ->> 'providerName') as data, o.pickup_start as at
      from rights r join offers o on o.id = r.offer_id join pickup_codes c on c.right_id = r.id
      where r.user_id = ${userId} and r.status = 'valid' and o.pickup_start < (${now}::timestamptz at time zone 'Asia/Tokyo')::date::timestamp at time zone 'Asia/Tokyo' + interval '2 days'
        and (r.item ->> 'consumeBy')::timestamptz > ${now}
      union all
      select * from (select 'notice:' || id, kind, right_id, data, created_at from notices where user_id = ${userId}
        order by created_at desc limit ${MAX_NOTICES}) n
    ) all_notices order by at`;
}
export async function notify(tx: TransactionSql, userId: string, kind: NoticeKind, rightId: string, data: Record<string, string>): Promise<void> {
  await tx`insert into notices (user_id, kind, right_id, data) values (${userId}, ${kind}, ${rightId}, ${tx.json(data)})`;
}

/** Everything stored, oldest first */
async function getStored(userId: string): Promise<Stored[]> {
  const rows = await db()<{ payload: Stored }[]>`
    select payload from chat_messages where user_id = ${userId} and payload ->> 'key' is not null order by id`;
  return rows.map((row) => row.payload);
}

/** What was done with the messages: the reaction to each key, and the latest earlier sets */
export async function getInbox(userId: string): Promise<{ reactions: Map<string, Reaction | null>; past: PastSet[] }> {
  const stored = await getStored(userId);
  return {
    reactions: new Map(stored.map(({ key, reaction }) => [key, reaction ?? null])),
    past: stored.filter((row): row is PastSet => row.dishes !== undefined).slice(-MAX_PAST),
  };
}

const allKeys = async (userId: string, prefs: Preferences, picked: InOrders, now: Date) =>
  [...currentKeys(prefs, picked, now), ...(await listNotices(userId, now)).map(({ key }) => key)];

export async function countUnread(userId: string, prefs: Preferences, picked: InOrders, now = new Date()): Promise<number> {
  const read = new Set((await getStored(userId)).map(({ key }) => key));
  return (await allKeys(userId, prefs, picked, now)).filter((key) => !read.has(key)).length;
}

/** Stores what was done with a message. The same key is only stored once */
export async function store(userId: string, message: Stored): Promise<void> {
  await db().begin(async (tx) => {
    await tx`select 1 from profiles where id = ${userId} for update`;
    const { count } = await tx`
      update chat_messages set payload = payload || ${tx.json(message)} where user_id = ${userId} and payload ->> 'key' = ${message.key}`;
    if (count === 0) await tx`insert into chat_messages (user_id, kind, payload) values (${userId}, 'guide', ${tx.json(message)})`;
  });
}

/** Changes the reaction to a message that is stored already. Returns whether it is */
export async function setReaction(userId: string, key: string, reaction: Reaction | null): Promise<boolean> {
  const { count } = await db()`
    update chat_messages set payload = payload || ${db().json({ reaction })} where user_id = ${userId} and payload ->> 'key' = ${key}`;
  return count > 0;
}

/** Marks the messages there are now as read. Returns whether any was new */
export async function markRead(userId: string, prefs: Preferences, picked: InOrders, now = new Date()): Promise<boolean> {
  const read = new Set((await getStored(userId)).map(({ key }) => key));
  const fresh = (await allKeys(userId, prefs, picked, now)).filter((key) => !read.has(key));
  for (const key of fresh) await store(userId, { key });
  return fresh.length > 0;
}
