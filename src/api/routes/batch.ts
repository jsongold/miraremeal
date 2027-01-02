import "server-only";
import { addDishes, addPlans, addShops, findShops, type NewDish, type NewPlan, type NewShop, removeSampleShops } from "@/lib/batch";
import { missingOf, EMPTY_DISH, parseDish } from "@/lib/dish-fields";
import { listDishes } from "@/lib/dishes";
import { isId } from "@/lib/ids";
import { parsePlan } from "@/lib/plan-fields";
import { listAllergens } from "@/lib/preferences";
import { parseShopDetails } from "@/lib/shop";
import { invalid, Refused, route } from "../route";

const MAX_ITEMS = 50;
type Item = Record<string, unknown>;
const isObject = (value: unknown): value is Item => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 200) => (typeof value === "string" && value.trim() !== "" && value.length <= max ? value.trim() : null);

/** Checks every item before any is stored. check returns the fields that are wrong, or what to store */
async function readAll<T extends object>(list: unknown, check: (item: Item) => T | string[] | Promise<T | string[]>): Promise<T[]> {
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_ITEMS || !list.every(isObject)) throw invalid();
  const ready: T[] = [];
  for (const [item, value] of list.entries()) {
    const result = isId(value.id) ? await check(value) : ["id"];
    if (Array.isArray(result)) throw new Refused(400, "wrong", { item, fields: result });
    ready.push(result);
  }
  return ready;
}
const shopsOf = (list: unknown) => findShops((Array.isArray(list) ? list : []).map((x) => x?.shopId).filter(isId));

function readShop(s: Item): NewShop | string[] {
  const fields = ["name", "address", "contact", "invoiceNumber", "latitude", "longitude"] as const;
  const parsed = parseShopDetails(Object.fromEntries(fields.map((f) => [f, String(s[f] ?? "")])) as Record<(typeof fields)[number], string>);
  const area = isObject(s.area) ? { id: text(s.area.id, 40), name: text(s.area.name, 40), en: text(s.area.en, 40) } : null;
  const { shipping = null, member = null, isSample = false } = s;
  const wrong = [
    ...("wrong" in parsed ? parsed.wrong : []),
    ...(area?.id && area.name && area.en ? [] : ["area"]),
    ...(shipping === null || (Number.isInteger(shipping) && Number(shipping) >= 0 && Number(shipping) <= 10_000) ? [] : ["shipping"]),
    ...(member === null || (typeof member === "string" && /^[^\s@]+@[^\s@]+$/.test(member)) ? [] : ["member"]),
    ...(typeof isSample === "boolean" ? [] : ["isSample"]),
  ];
  if (wrong.length > 0 || "wrong" in parsed) return wrong;
  return { ...parsed.details, id: s.id as string, area: area as NewShop["area"], shipping: shipping as number | null,
    member: (member as string | null)?.toLowerCase() ?? null, isSample: isSample as boolean };
}

function readDish(d: Item, shops: Map<string, boolean>, allergenIds: string[]): NewDish | string[] {
  const { id, shopId, status = "draft", cuisine = null, en = {}, image = null, ...rest } = d;
  const isSample = shops.get(shopId as string);
  const isDrawing = typeof image === "string" && /^\/meals\/[a-z]+\.svg$/.test(image);
  const parsed = parseDish({ name: "", ...rest, ...(isDrawing ? {} : { image }) }, allergenIds);
  const english = parseDish(en, []);
  const wrong = [
    ...(isSample === undefined ? ["shopId"] : []),
    ...("wrong" in parsed ? parsed.wrong : []),
    ...("wrong" in english || Object.keys(english.dish).some((f) => f !== "name" && f !== "cookingSteps") ? ["en"] : []),
    ...([null, "japanese", "western"].includes(cuisine as string) ? [] : ["cuisine"]),
    // Only the shop itself can say that the allergens are right and put a dish on sale
    ...(status === "draft" || (status === "published" && isSample) ? [] : ["status"]),
    ...(rest.allergensConfirmed && !isSample ? ["allergensConfirmed"] : []),
  ];
  if (wrong.length > 0 || "wrong" in parsed || "wrong" in english) return wrong;
  const fields = { ...parsed.dish, ...(isDrawing && { image }) };
  const missing = status === "published" ? missingOf({ ...EMPTY_DISH, ...fields }) : [];
  return missing.length > 0 ? missing
    : { id: id as string, shopId: shopId as string, status: status as NewDish["status"], cuisine: cuisine as NewDish["cuisine"], fields, en: english.dish as NewDish["en"] };
}

/** For programs that make catalog data. Each request has up to 50 items, and is stored completely or not at all */
export const batchRoutes = {
  "POST /batch/shops": route("batch", async ({ body }) => ({ added: await addShops(await readAll(body.shops, readShop)) })),
  "POST /batch/dishes": route("batch", async ({ body }) => {
    const [shops, allergens] = await Promise.all([shopsOf(body.dishes), listAllergens("ja")]);
    return { added: await addDishes(await readAll(body.dishes, (d) => readDish(d, shops, allergens.map((a) => a.id)))) };
  }),
  "POST /batch/plans": route("batch", async ({ body }) => {
    const shops = await shopsOf(body.plans);
    const dishes = new Map(await Promise.all([...shops.keys()].map(async (id) => [id, await listDishes(id)] as const)));
    return { added: await addPlans(await readAll<NewPlan>(body.plans, ({ id, shopId, ...input }) => {
      const own = dishes.get(shopId as string);
      const parsed = own ? parsePlan(input, own) : { wrong: ["shopId"] };
      return "plan" in parsed ? { id: id as string, shopId: shopId as string, plan: parsed.plan } : "wrong" in parsed ? parsed.wrong : [parsed.problem];
    })) };
  }),
  /** Only for sample shops. Their dishes, and the orders people made there, go too */
  "DELETE /batch/shops": route("batch", async ({ body: { ids } }) => {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_ITEMS || !ids.every(isId)) throw invalid();
    const shops = await findShops(ids);
    if ([...shops.values()].includes(false)) throw new Refused(409, "notSample");
    const failure = await removeSampleShops(ids);
    if (failure) throw new Refused(409, "inUse", { table: failure.inUse });
    return { removed: [...shops.keys()] };
  }),
};
