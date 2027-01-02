"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser, isDevLogin } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { gateway, type Outcome } from "@/lib/payments/gateway";
import { buyListing, getOrder, placeOrder, settle } from "@/lib/place-order";

/** Pays the plan as it was shown. Returns a message only when nothing was ordered */
export async function pay(proposalId: string, total: number, outcome: Outcome): Promise<string> {
  const m = (await getMessages()).checkout;
  const user = await getUser();
  if (!isId(proposalId) || !Number.isInteger(total)) return m.payFailures.failed;
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  let result: Awaited<ReturnType<typeof placeOrder>>;
  try {
    // Only a local environment can choose what happens
    result = await placeOrder(user.id, proposalId, total, isDevLogin() ? outcome : undefined);
  } catch (error) {
    console.error(error);
    return m.payFailures.failed;
  }
  if ("error" in result) { refresh(); return m.payFailures[result.error]; }
  redirect(`/checkout/result/${result.orderId}`);
}

/** Buys a dish that someone else offers. Returns a message only when nothing was ordered */
export async function payListing(listingId: string, total: number, outcome: Outcome): Promise<string> {
  const m = (await getMessages()).checkout;
  const user = await getUser();
  if (!user?.email) redirect("/login");
  if (!isId(listingId) || !Number.isInteger(total)) return m.payFailures.failed;
  let result: Awaited<ReturnType<typeof buyListing>>;
  try {
    result = await buyListing(user.id, listingId, total, isDevLogin() ? outcome : undefined);
  } catch (error) {
    console.error(error);
    return m.payFailures.failed;
  }
  if ("error" in result) { refresh(); return m.payFailures[result.error]; }
  redirect(`/checkout/result/${result.orderId}`);
}

/** Stands in for the message of a payment service, in a local environment */
export async function receiveNotice(orderId: string, outcome: Outcome): Promise<void> {
  const user = await getUser();
  if (!isDevLogin() || !user || !isId(orderId)) return;
  const order = await getOrder(user.id, orderId);
  const notice = order && gateway().readNotice({ reference: order.reference, outcome });
  if (notice) await settle(notice);
  refresh();
}
