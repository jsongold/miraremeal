import "server-only";
import { addDays, jstDate } from "@/lib/dates";
import { listDishes } from "@/lib/dishes";
import { addInquiry, INQUIRY_KINDS, listInquiries } from "@/lib/inquiries";
import { parseMonth } from "@/lib/order-views";
import { gateway } from "@/lib/payments/gateway";
import { parsePlan } from "@/lib/plan-fields";
import { addClosure, listClosures, listFees, listPlans, makeOffers, removeClosure, saveFee, savePlan, setPlanStatus } from "@/lib/plans";
import { getResaleTerms, listDue, listPayouts, listSales, listShopListings, saveResaleTerms } from "@/lib/sales";
import { getShopDetails, parseShopDetails, saveShopDetails, type ShopDetails } from "@/lib/shop";
import type { Shop } from "@/lib/dishes";
import { invalid, notFound, Refused, route } from "../route";
import { id, isObject, text } from "../values";

const wrong = (fields: string[]) => new Refused(400, "wrong", { fields });

async function storePlan(shop: Shop, planId: string | null, body: unknown): Promise<void> {
  const parsed = parsePlan(body, await listDishes(shop.providerId));
  if ("wrong" in parsed) throw wrong(parsed.wrong);
  if ("problem" in parsed) throw new Refused(400, parsed.problem, "names" in parsed ? { names: parsed.names } : {});
  if (!(await savePlan(shop, planId, parsed.plan))) throw notFound();
}
const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && addDays(value, 0) === value;

/** When and how a shop sells, what it earns, and its details */
export const shopSettingRoutes = {
  "GET /shop/plans": route("shop", async ({ shop: { providerId } }) => {
    await makeOffers(providerId);
    const [plans, dishes, fees, closures] = await Promise.all([listPlans(providerId), listDishes(providerId), listFees(providerId), listClosures(providerId)]);
    return { plans, fees, closures, dishes: dishes.filter((d) => d.status !== "stopped").map(({ id, name, storageId }) => ({ id, name, storageId })) };
  }),
  "POST /shop/plans": route("shop", ({ shop, body }) => storePlan(shop, null, body)),
  "POST /shop/plans/:id": route("shop", ({ shop, params, body }) => storePlan(shop, id(params.id), body)),
  "POST /shop/plans/:id/status": route("shop", async ({ shop, params, body }) => {
    const status = (["active", "stopped", "deleted"] as const).find((s) => s === body.status);
    if (!status) throw invalid();
    if (!(await setPlanStatus(shop, id(params.id), status))) throw notFound();
  }),
  /** fees has a fee for each area ID. null stops the delivery there */
  "POST /shop/fees": route("shop", async ({ shop, body: { fees } }) => {
    if (!isObject(fees)) throw invalid();
    const areas = new Set((await listFees(shop.providerId)).map((f) => f.areaId));
    const bad = Object.entries(fees).filter(([area, fee]) => !areas.has(area) || (fee !== null && !(Number.isInteger(fee) && Number(fee) >= 0 && Number(fee) <= 10_000)));
    if (bad.length > 0) throw wrong(bad.map(([area]) => area));
    for (const [area, fee] of Object.entries(fees)) await saveFee(shop, area, fee as number | null);
  }),
  "POST /shop/closures": route("shop", async ({ shop, body: { from, to } }) => {
    if (!isDate(from) || !isDate(to) || from > to) throw wrong(["from", "to"]);
    await addClosure(shop, from, to);
  }),
  "DELETE /shop/closures/:id": route("shop", ({ shop, params }) => removeClosure(shop, id(params.id))),

  "GET /shop/sales": route("shop", async ({ shop: { providerId }, query }) => {
    const month = parseMonth(query.get("month"), jstDate(new Date()));
    const [sales, payouts, due, terms, listings] = await Promise.all([
      listSales(providerId, month), listPayouts(providerId), listDue(providerId), getResaleTerms(providerId), listShopListings(providerId),
    ]);
    return { month, sales, payouts, due: Math.max(0, due[0]?.amount ?? 0), terms, listings, isMock: gateway().isMock };
  }),
  "POST /shop/resale-terms": route("shop", async ({ shop, body: { allowed, closeHours } }) => {
    if (typeof allowed !== "boolean") throw invalid();
    if (!Number.isInteger(closeHours) || Number(closeHours) < 0 || Number(closeHours) > 72) throw wrong(["closeHours"]);
    await saveResaleTerms(shop.providerId, { resaleAllowed: allowed, resaleCloseHours: Number(closeHours) });
  }),

  "GET /shop/details": route("shop", async ({ shop: { providerId } }) => {
    const [details, inquiries] = await Promise.all([getShopDetails(providerId), listInquiries(providerId)]);
    return { details, inquiries };
  }),
  "POST /shop/details": route("shop", async ({ shop, body }) => {
    const fields = ["name", "address", "contact", "invoiceNumber", "latitude", "longitude"] as const;
    const parsed = parseShopDetails(Object.fromEntries(fields.map((f) => [f, String(body[f] ?? "")])) as Record<keyof ShopDetails, string>);
    if ("wrong" in parsed) throw wrong(parsed.wrong);
    await saveShopDetails(shop.providerId, parsed.details);
  }),
  "POST /shop/inquiries": route("shop", async ({ shop, body }) => {
    const kind = INQUIRY_KINDS.find((k) => k === body.kind);
    const number = String(body.number ?? "").normalize("NFKC").trim().toUpperCase() || null;
    if (!kind || (number && !/^[A-Z0-9]{1,12}$/.test(number))) throw wrong([kind ? "number" : "kind"]);
    await addInquiry(shop, { kind, orderNumber: number, body: text(body.body, 1000) });
  }),
};
