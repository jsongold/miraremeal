"use server";

import { refresh } from "next/cache";
import { shopText as t } from "@/lib/i18n/shop-ja";
import { isId } from "@/lib/ids";
import { addInquiry, INQUIRY_KINDS } from "@/lib/inquiries";
import { cancelOffer } from "@/lib/refunds";
import { saveResaleTerms } from "@/lib/sales";
import { requireShop } from "@/lib/shop";
import type { Result } from "./actions";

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
