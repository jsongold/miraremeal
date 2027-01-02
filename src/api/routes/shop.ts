import "server-only";
import { jstDate } from "@/lib/dates";
import { findRight, moveDelivery, receive } from "@/lib/handover";
import { isId } from "@/lib/ids";
import { closeListings } from "@/lib/resale";
import { getShopDetails } from "@/lib/shop";
import { countNewOrders, listShopOrders, seeOrders } from "@/lib/shop-orders";
import { invalid, route } from "../route";
import { id } from "../values";

/** What a shop does with its orders */
export const shopRoutes = {
  "GET /shop": route("shop", async ({ shop }) => {
    const [{ name }, newOrders] = await Promise.all([getShopDetails(shop.providerId), countNewOrders(shop.userId)]);
    return { name, newOrders };
  }),
  "GET /shop/orders": route("shop", ({ shop }) => listShopOrders(shop.providerId, jstDate(new Date()))),
  "POST /shop/orders/seen": route("shop", ({ shop }) => seeOrders(shop.userId)),
  /** code is what was scanned or typed. Answers null if this shop has no such dish */
  "POST /shop/pickups/lookup": route("shop", async ({ shop, body }) => {
    if (typeof body.code !== "string" || body.code.length > 500) throw invalid();
    await closeListings();
    return findRight(shop, body.code);
  }),
  /** refusal says why the dish was not handed over, and is null when it was */
  "POST /shop/rights/:id/receive": route("shop", async ({ shop, params }) => ({ refusal: await receive(shop, id(params.id)) })),
  "POST /shop/deliveries": route("shop", async ({ shop, body: { rightIds, to } }) => {
    if (!Array.isArray(rightIds) || rightIds.length > 200 || !rightIds.every(isId) || (to !== "shipped" && to !== "received")) throw invalid();
    return { moved: await moveDelivery(shop, rightIds, to) };
  }),
};
