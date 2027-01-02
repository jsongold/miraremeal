import "server-only";
import { isDevLogin } from "@/lib/auth";
import { getPickup, getShared, qrPath } from "@/lib/handover";
import { gateway, type Outcome } from "@/lib/payments/gateway";
import { buyListing, getOrder, placeOrder, settle } from "@/lib/place-order";
import { closeListings } from "@/lib/resale";
import { notFound, Refused, route } from "../route";
import { id, localeOf, yen } from "../values";

/** Only a local environment can choose what becomes of a payment */
const outcomeOf = (value: unknown): Outcome | undefined =>
  isDevLogin() ? (["success", "failure", "pending"] as const).find((o) => o === value) : undefined;
function placed<T extends object>(result: T | { error: "changed" | "soldOut" }): T {
  if ("error" in result) throw new Refused(409, result.error);
  return result;
}

/** Paying, and picking up what was paid */
export const orderRoutes = {
  // Sending an order again returns the one that is already there
  "POST /orders": route("member", async ({ user, body }) =>
    placed(await placeOrder(user.id, id(body.planId), yen(body.total), outcomeOf(body.outcome)))),
  "POST /resale/:id/orders": route("member", async ({ user, params, body }) =>
    placed(await buyListing(user.id, id(params.id), yen(body.total), outcomeOf(body.outcome)))),
  "GET /orders/:id": route("user", async ({ user, params }) => {
    const order = await getOrder(user.id, id(params.id));
    if (!order) throw notFound();
    const { number, status, total, proposalId, canRetry } = order;
    return { id: order.id, number, status, total, planId: proposalId, canRetry, isMock: gateway().isMock, canChoose: isDevLogin() };
  }),
  /** Stands in for the message of a payment service, in a local environment */
  "POST /orders/:id/notice": route("user", async ({ user, params, body }) => {
    const order = isDevLogin() ? await getOrder(user.id, id(params.id)) : null;
    const notice = order && gateway().readNotice({ reference: order.reference, outcome: outcomeOf(body.outcome) });
    if (!notice) throw notFound();
    await settle(notice);
  }),

  "GET /rights/:id/pickup": route("user", async ({ user, params, query }) => {
    await closeListings();
    const pickup = await getPickup(user.id, id(params.id), localeOf(query));
    if (!pickup) throw notFound();
    return { ...pickup, sharePath: qrPath(pickup.token) };
  }),
  "GET /pickups/:token": route("anyone", async ({ params, query }) => {
    const pickup = await getShared(params.token!, localeOf(query));
    if (!pickup) throw notFound();
    return { ...pickup, sharePath: qrPath(pickup.token) };
  }),
};
