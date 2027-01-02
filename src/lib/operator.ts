import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getUser, passedSecondStep } from "./auth";
import { db } from "./db";
import type { RightStatus } from "./order-views";
import { post } from "./payments/ledger";
import { refundRights, sendRefunds } from "./refunds";

// What the operator does by hand. Everything keeps who did it and why, and money needs a second person (K-2, K-3).

export async function isOperator(userId: string): Promise<boolean> {
  const rows = await db()`select from profiles where id = ${userId} and role = 'operator'`;
  return rows.length > 0;
}

/** Every operator screen and action starts here. Sends everyone else away */
export const requireOperator = cache(async (): Promise<string> => {
  const user = await getUser();
  if (!user?.email) redirect("/login");
  if (!(await isOperator(user.id))) redirect("/me");
  if (!(await passedSecondStep(user.id))) redirect("/shop/verify");
  return user.id;
});

// Emergency stops ----------------------------------------------------------

export const SCOPES = ["area", "provider", "menu", "agent"] as const;
export type Scope = (typeof SCOPES)[number];
export type Stop = { id: string; scope: Scope; target: string; name: string | null; reason: string; stoppedAt: Date };
export type Target = { scope: Scope; id: string; name: string };

/** What can be stopped. Dishes are named with their shop */
export async function listTargets(): Promise<Target[]> {
  return db()<Target[]>`
    select 'area' as scope, id, name from areas
    union all select 'provider', id::text, name from providers
    union all select 'menu', m.id::text, p.name || ' ' || m.name from menus m join providers p on p.id = m.provider_id where m.status = 'published'
    union all select 'agent', 'all', null order by 1, 3`;
}
export async function listStops(): Promise<Stop[]> {
  return db()<Stop[]>`
    select s.id, s.scope, s.target, s.reason, s.stopped_at, coalesce(a.name, p.name, m.name) as name from stops s
      left join areas a on s.scope = 'area' and a.id = s.target
      left join providers p on s.scope = 'provider' and p.id::text = s.target
      left join menus m on s.scope = 'menu' and m.id::text = s.target
    where s.lifted_at is null order by s.stopped_at desc`;
}
/** Stops at once. What is already ordered stays. Returns false if there is no such thing */
export async function addStop(operatorId: string, scope: Scope, target: string, reason: string): Promise<boolean> {
  if (!(await listTargets()).some((t) => t.scope === scope && t.id === target)) return false;
  await db()`insert into stops (scope, target, reason, stopped_by) values (${scope}, ${target}, ${reason}, ${operatorId})
    on conflict do nothing`;
  return true;
}
export async function liftStop(operatorId: string, id: string): Promise<void> {
  await db()`update stops set lifted_at = now(), lifted_by = ${operatorId} where id = ${id} and lifted_at is null`;
}
// Money --------------------------------------------------------------------

/** A dish of an order, found by its number. Without who bought it */
export type OrderedDish = { rightId: string; name: string; providerName: string; price: number; status: RightStatus; start: Date };
export async function findOrder(number: string): Promise<OrderedDish[]> {
  return db()<OrderedDish[]>`
    select r.id as right_id, r.item ->> 'name' as name, r.item ->> 'providerName' as provider_name, (r.item ->> 'price')::integer as price,
      r.status, o.pickup_start as start
    from orders ord join rights r on r.order_id = ord.id join offers o on o.id = r.offer_id
    where ord.number = ${number} order by o.pickup_start, r.id`;
}

/** Money received outside the app for an order */
export type Received = { method: "cash" | "transfer"; recordedAt: Date };
export async function getReceived(number: string): Promise<Received | null> {
  const [row] = await db()<Received[]>`
    select m.method, m.recorded_at from manual_payments m join orders o on o.id = m.order_id where o.number = ${number}`;
  return row ?? null;
}
/** Returns false if there is no such paid order, or it was recorded already */
export async function recordReceived(operatorId: string, number: string, method: Received["method"]): Promise<boolean> {
  const rows = await db()`insert into manual_payments (order_id, method, recorded_by)
    select id, ${method}, ${operatorId} from orders where number = ${number} and status = 'paid' on conflict do nothing returning order_id`;
  return rows.length > 0;
}

const REFUNDABLE: RightStatus[] = ["valid", "on_sale", "shipped", "received", "expired"];
export type Adjustment = {
  id: string; kind: "refund" | "shop"; name: string; orderNumber: string | null; amount: number; reason: string; isOwn: boolean; askedAt: Date;
};
export async function listAdjustments(operatorId: string): Promise<Adjustment[]> {
  return db()<Adjustment[]>`
    select a.id, a.kind, coalesce(r.item ->> 'name', p.name) as name, o.number as order_number,
      coalesce(a.amount, (r.item ->> 'price')::integer) as amount, a.reason, a.asked_by = ${operatorId} as is_own, a.asked_at
    from adjustments a left join rights r on r.id = a.right_id left join orders o on o.id = r.order_id left join providers p on p.id = a.provider_id
    where a.status = 'waiting' order by a.asked_at`;
}

/** Asks for a dish to be refunded. Nothing moves until someone else approves */
export async function askRefund(operatorId: string, rightId: string, reason: string): Promise<boolean> {
  const rows = await db()`
    insert into adjustments (kind, right_id, reason, asked_by)
    select 'refund', id, ${reason}, ${operatorId} from rights where id = ${rightId} and status = any(${REFUNDABLE}::text[])
    on conflict do nothing returning id`;
  return rows.length > 0;
}
/** Asks to pay a shop more, or less if the amount is negative */
export async function askShopAmount(operatorId: string, providerId: string, amount: number, reason: string): Promise<boolean> {
  const rows = await db()`
    insert into adjustments (kind, provider_id, amount, reason, asked_by)
    select 'shop', id, ${amount}, ${reason}, ${operatorId} from providers where id = ${providerId} returning id`;
  return rows.length > 0;
}

/** Approves or rejects. The person who asked can only reject */
export async function decide(operatorId: string, id: string, approve: boolean): Promise<"done" | "own" | "gone"> {
  const refunds = await db().begin(async (tx) => {
    const [row] = await tx<{ kind: "refund" | "shop"; rightId: string; providerId: string; amount: number; reason: string; askedBy: string }[]>`
      select kind, right_id, provider_id, amount, reason, asked_by from adjustments where id = ${id} and status = 'waiting' for update`;
    if (!row) return "gone" as const;
    if (approve && row.askedBy === operatorId) return "own" as const;
    const mark = (status: string) => tx`update adjustments set status = ${status}, decided_by = ${operatorId}, decided_at = now() where id = ${id}`;
    if (!approve) { await mark("rejected"); return []; }
    await mark("approved");
    if (row.kind === "refund") {
      const sent = await refundRights(tx, [row.rightId], REFUNDABLE, row.reason, operatorId);
      if (sent.length > 0) return sent;
      // The shop refunded it meanwhile
      await mark("rejected");
      return "gone" as const;
    }
    await post(tx, "adjustment", [
      { account: "shop", amount: -row.amount, providerId: row.providerId, note: row.reason }, { account: "platform", amount: row.amount, note: row.reason },
    ]);
    return [];
  });
  if (typeof refunds === "string") return refunds;
  await sendRefunds(refunds);
  return "done";
}
