"use server";

import { refresh } from "next/cache";
import { type Found, findRight, moveDelivery, receive, type Refusal } from "@/lib/handover";
import { shopText as t } from "@/lib/i18n/shop-ja";
import { isId } from "@/lib/ids";
import { addInquiry, INQUIRY_KINDS } from "@/lib/inquiries";
import { cancelOffer } from "@/lib/refunds";
import { saveResaleTerms } from "@/lib/sales";
import { requireShop } from "@/lib/shop";
import { closeListings } from "@/lib/resale";
import { seeOrders } from "@/lib/shop-orders";
import type { Result } from "./actions";

export async function markSeen(): Promise<void> {
  await seeOrders((await requireShop()).userId);
  refresh();
}

export async function lookUp(text: string): Promise<Found | null> {
  await closeListings();
  return findRight(await requireShop(), String(text).slice(0, 500));
}

/** Returns why it could not be given, or null */
export async function give(rightId: string): Promise<Refusal | "gone" | null> {
  const shop = await requireShop();
  return isId(rightId) ? receive(shop, rightId) : "gone";
}

export async function moveOn(rightIds: string[], to: "shipped" | "received"): Promise<void> {
  const shop = await requireShop();
  if (Array.isArray(rightIds) && rightIds.length <= 200 && rightIds.every(isId) && (to === "shipped" || to === "received")) {
    await moveDelivery(shop, rightIds, to);
  }
  refresh();
}

/** Cancels a dish for one time and refunds everyone who ordered it */
export async function cancelDelivery(offerId: string, reason: string): Promise<Result> {
  const shop = await requireShop();
  const why = String(reason).trim().slice(0, 200);
  if (!why) return { ok: false, message: t.cannot.needReason };
  const count = isId(offerId) ? await cancelOffer(shop, offerId, why) : null;
  refresh();
  return count === null ? { ok: false, message: t.form.gone } : { ok: true, message: t.cannot.done(count) };
}

export async function ask(_last: Result | null, form: FormData): Promise<Result> {
  const shop = await requireShop();
  const kind = INQUIRY_KINDS.find((k) => k === form.get("kind"));
  const orderNumber = String(form.get("number") ?? "").normalize("NFKC").trim().toUpperCase() || null;
  const body = String(form.get("body") ?? "").trim();
  if (!kind || !body || body.length > 1000 || (orderNumber && !/^[A-Z0-9]{1,12}$/.test(orderNumber))) return { ok: false, message: t.inquiries.wrong };
  await addInquiry(shop, { kind, orderNumber, body });
  refresh();
  return { ok: true, message: t.inquiries.sent };
}

export async function saveResale(_last: Result | null, form: FormData): Promise<Result> {
  const shop = await requireShop();
  const hours = String(form.get("hours") ?? "").normalize("NFKC").trim();
  if (!/^\d{1,2}$/.test(hours) || Number(hours) > 72) return { ok: false, message: t.sales.closeWrong };
  await saveResaleTerms(shop.providerId, { resaleAllowed: form.get("allowed") === "on", resaleCloseHours: Number(hours) });
  refresh();
  return { ok: true, message: t.saved };
}
