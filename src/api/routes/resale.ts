import "server-only";
import { getAddress } from "@/lib/addresses";
import { isDevLogin } from "@/lib/auth";
import { gateway } from "@/lib/payments/gateway";
import { getPreferences, getTaps } from "@/lib/preferences";
import { listListings, offerRight, withdraw } from "@/lib/resale";
import { isResaleOn } from "@/lib/settings";
import { loadViewer } from "@/lib/viewer";
import { invalid, notFound, route } from "../route";
import { id, localeOf } from "../values";

const mustBeOn = async () => { if (!(await isResaleOn())) throw notFound(); };

/** Dishes that people pass on to others. Buying one is with the orders */
export const resaleRoutes = {
  /** Without the dishes that the person cannot eat */
  "GET /resale": route("member", async ({ user, query }) => {
    await mustBeOn();
    const viewer = await loadViewer(user);
    return viewer ? listListings(user.id, viewer.prefs, localeOf(query)) : [];
  }),
  /** The allergens are always answered before paying, as in the order review. listing is null if it is gone */
  "GET /resale/:id": route("member", async ({ user, params, query }) => {
    await mustBeOn();
    const prefs = await getPreferences(user.id);
    if (!prefs || !(await getTaps(user.id)).allergensAnswered) return { allergensAnswered: false as const };
    const [[listing], address] = await Promise.all([listListings(user.id, prefs, localeOf(query), id(params.id)), getAddress(user.id)]);
    const { isMock } = gateway();
    return { allergensAnswered: true as const, listing: listing ?? null, address, isMock, canChoose: isMock && isDevLogin() };
  }),
  /** Offers a dish to others, or takes it back. failure says why not, and is null if it worked */
  "POST /rights/:id/resale": route("member", async ({ user, params, body: { offer } }) => {
    if (typeof offer !== "boolean") throw invalid();
    return { failure: await (offer ? offerRight : withdraw)(user.id, id(params.id)) };
  }),
};
