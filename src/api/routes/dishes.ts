import "server-only";
import { readChat } from "@/lib/dish-chat";
import { parseDish } from "@/lib/dish-fields";
import { addDrafts, type Change, changeDishes, type Failure, getDish, listDishes, undoChanges } from "@/lib/dishes";
import { savePhoto } from "@/lib/photos";
import { listAllergens } from "@/lib/preferences";
import { cancelOffer, listAffected } from "@/lib/refunds";
import { isAgentStopped } from "@/lib/settings";
import { invalid, notFound, Refused, route } from "../route";
import { id, isObject, readItems, text } from "../values";

const allergenIds = async () => (await listAllergens("ja")).map((a) => a.id);
function changed<T extends object>(result: T | Failure): T {
  if (!("error" in result)) return result;
  const { error, ...rest } = result;
  throw new Refused(409, error, "missing" in rest ? { fields: rest.missing } : rest);
}

/** The catalog of a shop. Dishes are added and changed in lists, all or nothing */
export const dishRoutes = {
  "GET /shop/dishes": route("shop", ({ shop }) => listDishes(shop.providerId)),
  "GET /shop/dishes/:id": route("shop", async ({ shop, params }) => {
    const dish = await getDish(shop.providerId, id(params.id));
    if (!dish) throw notFound();
    /** affected has the times that cannot be provided if the dish cannot be made */
    return { dish, affected: await listAffected(shop, dish.id) };
  }),
  /** Adds drafts. Each needs at least a name */
  "POST /shop/dishes": route("shop", async ({ shop, body }) => {
    const allergens = await allergenIds();
    return { ids: await addDrafts(shop, await readItems(body.dishes, (item) => {
      const parsed = parseDish({ name: "", ...item }, allergens);
      return "wrong" in parsed ? parsed.wrong : parsed.dish;
    })) };
  }),
  /** Each change has id, set, and seen: what the person saw. batchId undoes them together */
  "POST /shop/dishes/changes": route("shop", async ({ shop, body }) => {
    const allergens = await allergenIds();
    const changes = await readItems<Change>(body.changes, (item) => {
      const { status, ...fields } = isObject(item.set) ? item.set : {};
      const parsed = parseDish(fields, allergens);
      const wrong = [...("wrong" in parsed ? parsed.wrong : []), ...([undefined, "published", "stopped"].includes(status as string) ? [] : ["status"])];
      if (wrong.length > 0 || "wrong" in parsed) return wrong;
      return { id: id(item.id), set: { ...parsed.dish, ...(status !== undefined && { status: status as "published" }) }, ...(isObject(item.seen) && { seen: item.seen }) };
    }, 200);
    return changed(await changeDishes(shop, changes, body.source === "chat" ? "chat" : "form"));
  }),
  "POST /shop/dishes/undo": route("shop", async ({ shop, body }) => changed(await undoChanges(shop, id(body.batchId)))),

  /** Makes drafts right away, since nobody can buy them. Changes are only proposed, for the shop to confirm */
  "POST /shop/chat": route("shop", async ({ shop, body }) => {
    const isStopped = await isAgentStopped();
    const read = readChat(isStopped ? "" : text(body.text, 2000), await listDishes(shop.providerId));
    const drafts = read.drafts.map((draft) => ({ ...draft, name: draft.name.slice(0, 40) })).filter((draft) => "dish" in parseDish(draft, [])).slice(0, 20);
    const ids = drafts.length > 0 ? await addDrafts(shop, drafts) : [];
    return { isStopped, drafts: ids.map((id, i) => ({ id, name: drafts[i]!.name })), changes: read.changes, unclear: read.unclear.map((u) => u.names), unread: read.unread };
  }),

  /** data is the picture in base64 */
  "POST /shop/photos": route("shop", async ({ shop, body }) => {
    const address = typeof body.data === "string" ? await savePhoto(shop, Buffer.from(body.data, "base64")) : null;
    if (!address) throw invalid();
    return { address };
  }, 1_400_000),

  /** Cancels a dish for one time and refunds everyone who ordered it */
  "POST /shop/offers/:id/cancel": route("shop", async ({ shop, params, body }) => {
    const count = await cancelOffer(shop, id(params.id), text(body.reason, 200));
    if (count === null) throw notFound();
    return { count };
  }),
};
