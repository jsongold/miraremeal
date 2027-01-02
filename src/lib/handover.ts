import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import type { TransactionSql } from "postgres";
import { jstDate } from "./dates";
import { db } from "./db";
import type { Shop } from "./dishes";
import type { Locale } from "./i18n/locales";
import type { RightStatus } from "./order-views";
import { changeRights } from "./rights";

// Handing over a dish: the code of the buyer, what the shop reads, and the only place that decides if it can be given.

/** Makes the codes of rights that are picked up. Rights that have one keep it */
export async function issueCodes(tx: TransactionSql, rightIds: string[]): Promise<void> {
  const rows = await tx<{ id: string; providerId: string; date: string }[]>`
    select r.id, m.provider_id, (o.pickup_start at time zone 'Asia/Tokyo')::date::text as date
    from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
    where r.id = any(${rightIds}::uuid[]) and o.method = 'pickup' and not exists (select from pickup_codes c where c.right_id = r.id)
    order by m.provider_id`;
  for (const { id, providerId, date } of rows) {
    // One at a time per shop, so that two orders never pick the same number
    await tx`select from providers where id = ${providerId} for no key update`;
    const used = new Set((await tx<{ number: string }[]>`
      select number from pickup_codes where provider_id = ${providerId} and pickup_date = ${date}::date`).map((r) => r.number));
    if (used.size >= 9000) throw new Error("No pickup numbers left");
    let number: string;
    do number = String(randomInt(10_000)).padStart(4, "0"); while (used.has(number));
    await tx`insert into pickup_codes ${tx({ rightId: id, providerId, pickupDate: date, number, token: randomBytes(24).toString("base64url") })}`;
  }
}

type Item = {
  name: string; nameTranslations?: Partial<Record<Locale, string>>; image: string | null; allergens: string[]; method: "pickup" | "delivery";
  providerName: string; providerAddress: string; pickupStart: string; pickupEnd: string; consumeBy: string; storageId: "ambient" | "chilled" | "frozen";
  needsCooking: boolean; cookingSteps: string[];
};
export type Pickup = {
  rightId: string; status: RightStatus; token: string; number: string;
  name: string; image: string | null; allergens: string[]; providerName: string; providerAddress: string; needsCooking: boolean;
  start: Date; end: Date; consumeBy: Date;
};
type PickupRow = { rightId: string; status: RightStatus; token: string; number: string; item: Item };
const toPickup = ({ item, ...row }: PickupRow, locale: Locale): Pickup => ({
  ...row, name: item.nameTranslations?.[locale] ?? item.name, image: item.image, allergens: item.allergens, needsCooking: item.needsCooking,
  providerName: item.providerName, providerAddress: item.providerAddress,
  start: new Date(item.pickupStart), end: new Date(item.pickupEnd), consumeBy: new Date(item.consumeBy),
});

/** The code of the user's own right, or null if it has none */
export async function getPickup(userId: string, rightId: string, locale: Locale): Promise<Pickup | null> {
  const [row] = await db()<PickupRow[]>`
    select r.id as right_id, r.status, r.item, c.token, c.number from rights r join pickup_codes c on c.right_id = r.id
    where r.id = ${rightId} and r.user_id = ${userId}`;
  return row ? toPickup(row, locale) : null;
}

/** What someone with the link sees. Never the price, the order or who bought it */
export async function getShared(token: string, locale: Locale): Promise<Pickup | null> {
  const [row] = await db()<PickupRow[]>`
    select r.id as right_id, r.status, r.item, c.token, c.number from rights r join pickup_codes c on c.right_id = r.id where c.token = ${token}`;
  return row ? toPickup(row, locale) : null;
}

export const qrPath = (token: string) => `/r/${token}`;
/** Reads what was scanned or typed: a link with a token, or a number */
export function readCode(text: string): { token: string } | { number: string } | null {
  const plain = text.normalize("NFKC").trim();
  const token = /\/r\/([\w-]{32})$/.exec(plain)?.[1];
  return token ? { token } : /^\d{4}$/.test(plain) ? { number: plain } : null;
}

export type Refusal = "delivery" | "received" | "sold" | "refunded" | "expired" | "onSale" | "wrongDay" | "pastUseBy";
/** Why a dish cannot be given now. Late on the same day is fine until the use-by time */
export function refusalOf(right: { status: RightStatus; item: Pick<Item, "method" | "pickupStart" | "consumeBy"> }, now: Date): Refusal | null {
  const { status, item } = right;
  return item.method === "delivery" ? "delivery"
    : status === "received" || status === "sold" || status === "refunded" || status === "expired" ? status
    : status === "on_sale" ? "onSale"
    : jstDate(new Date(item.pickupStart)) !== jstDate(now) ? "wrongDay"
    : new Date(item.consumeBy) <= now ? "pastUseBy"
    : null;
}

/** What the shop sees after reading a code. There is no name of the buyer here or anywhere else in the shop screens */
export type Found = {
  rightId: string; orderNumber: string | null; name: string; image: string | null; allergens: string[]; start: Date; end: Date; consumeBy: Date;
  refusal: Refusal | null; receivedAt: Date | null; late: boolean;
};
type FoundRow = { rightId: string; status: RightStatus; item: Item; orderNumber: string | null; receivedAt: Date | null };

/** Finds a right of this shop by its code. A number only works on its day */
export async function findRight(shop: Shop, text: string, now = new Date()): Promise<Found | null> {
  const code = readCode(text);
  if (!code) return null;
  const sql = db();
  const [row] = await sql<FoundRow[]>`
    select r.id as right_id, r.status, r.item, o.number as order_number,
      (select max(e.changed_at) from right_events e where e.right_id = r.id and e.to_status = 'received') as received_at
    from pickup_codes c join rights r on r.id = c.right_id left join orders o on o.id = r.order_id
    where c.provider_id = ${shop.providerId}
      and ${"token" in code ? sql`c.token = ${code.token}` : sql`c.number = ${code.number} and c.pickup_date = ${jstDate(now)}::date`}`;
  if (!row) return null;
  const { rightId, orderNumber, receivedAt, item } = row;
  const end = new Date(item.pickupEnd);
  return {
    rightId, orderNumber, receivedAt, name: item.name, image: item.image, allergens: item.allergens,
    start: new Date(item.pickupStart), end, consumeBy: new Date(item.consumeBy), refusal: refusalOf(row, now), late: now > end,
  };
}

/** Records that a dish was given. It cannot be taken back. Two devices at once make one record */
export async function receive(shop: Shop, rightId: string, now = new Date()): Promise<Refusal | "gone" | null> {
  return db().begin(async (tx) => {
    const [right] = await tx<{ status: RightStatus; item: Item }[]>`
      select r.status, r.item from rights r join pickup_codes c on c.right_id = r.id
      where r.id = ${rightId} and c.provider_id = ${shop.providerId} for update of r`;
    if (!right) return "gone";
    const refusal = refusalOf(right, now);
    if (refusal) return refusal;
    await changeRights(tx, [rightId], ["valid"], "received", "handed over", shop.userId);
    return null;
  });
}

/** Moves deliveries of this shop on by one step: sent, and then delivered. Returns how many changed */
export async function moveDelivery(shop: Shop, rightIds: string[], to: "shipped" | "received"): Promise<number> {
  return db().begin(async (tx) => {
    const own = await tx<{ id: string }[]>`
      select r.id from rights r join offers o on o.id = r.offer_id join menus m on m.id = o.menu_id
      where r.id = any(${rightIds}::uuid[]) and m.provider_id = ${shop.providerId} and o.method = 'delivery'`;
    const changed = await changeRights(tx, own.map((r) => r.id), [to === "shipped" ? "valid" : "shipped"], to, to === "shipped" ? "sent" : "delivered", shop.userId);
    return changed.length;
  });
}
