import "server-only";
import { type AddressField, parseAddress } from "@/lib/address-fields";
import { getAddress, saveAddress } from "@/lib/addresses";
import { isDevLogin, requestLogin, signOut } from "@/lib/auth";
import { amountsOf } from "@/lib/budget";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { isId } from "@/lib/ids";
import { pagePath } from "@/lib/next-path";
import { listLevels } from "@/lib/offers";
import { isOperator } from "@/lib/operator";
import { parsePreferences } from "@/lib/parse-preferences";
import { getTaps, listAllergens, listAreas, listEfforts, savePreferences, saveTaps } from "@/lib/preferences";
import { getPanelSettings, getSearchSettings, getSupport } from "@/lib/settings";
import { getShopOf } from "@/lib/shop";
import { Refused, route } from "../route";
import { localeOf } from "../values";
import { startedBy, viewerOf } from "../viewer";

const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;
const ids = <T,>(list: { id: T }[]) => list.map(({ id }) => id);

/** Who the person is, and what they set */
export const accountRoutes = {
  /** Also answers people who have to sign up before anything else */
  "GET /session": route("visitor", async ({ user }) => ({ email: user?.email ?? null, isDevLogin: isDevLogin() })),
  /** signedIn is false when an email was sent. planId is the plan of someone who signs up while ordering, and next the page to return to */
  "POST /login": route("anyone", async ({ body }) => {
    const email = typeof body.email === "string" ? body.email.trim() : "";
    if (!email) throw new Refused(400, "emailMissing");
    if (email.length > 254 || !EMAIL.test(email)) throw new Refused(400, "emailInvalid");
    const result = await requestLogin(email, isId(body.planId) ? body.planId : null, pagePath(body.next));
    if (result !== "signedIn" && result !== "sent") throw new Refused(409, result);
    return { signedIn: result === "signedIn" };
  }),
  "POST /logout": route("anyone", () => signOut()),

  /** allergensAnswered tells "nothing to leave out" from never asked */
  "GET /me": route("visitor", async ({ user }) => {
    const { userId, prefs, answered } = await viewerOf(user);
    const email = user?.email ?? null;
    const [taps, support, shopId, isOperating] = await Promise.all([
      userId && answered ? getTaps(userId) : null, getSupport(), user && email ? getShopOf(user.id) : null, user && email ? isOperator(user.id) : false,
    ]);
    return { email, prefs, allergensAnswered: taps?.allergensAnswered ?? false, runsShop: shopId !== null, isOperator: isOperating, support: support ?? null };
  }),
  /** What the preferences and the conditions of Search can be set to */
  "GET /choices": route("anyone", async ({ query }) => {
    const locale = localeOf(query);
    const [{ budgets }, areas, efforts, levels, allergens, search] = await Promise.all([
      getPanelSettings(), listAreas(locale), listEfforts(locale), listLevels(locale), listAllergens(locale), getSearchSettings(),
    ]);
    return { budgets: amountsOf(budgets.plan), areas, efforts, levels, allergens, search };
  }),
  /**
   * Changes some preferences. The set in the inbox starts again from them.
   * noAllergens answers that there is none to leave out, which an empty list alone does not.
   */
  "POST /preferences": route("visitor", async ({ user, body: { change, noAllergens } }) => {
    const { userId, prefs: saved } = await startedBy(user);
    const [{ budgets }, areas, allergens, efforts] = await Promise.all([
      getPanelSettings(), listAreas(DEFAULT_LOCALE), listAllergens(DEFAULT_LOCALE), listEfforts(DEFAULT_LOCALE),
    ]);
    const sent = typeof change === "object" ? change : null;
    const prefs = parsePreferences({ ...saved, ...sent },
      { budgets: amountsOf(budgets.plan), areaIds: ids(areas), allergenIds: ids(allergens), efforts: ids(efforts) });
    if (typeof prefs === "string") throw new Refused(400, prefs);
    const taps = await getTaps(userId);
    if (sent && "excludedAllergens" in sent) taps.allergensAnswered = prefs.excludedAllergens.length > 0 || noAllergens === true;
    await savePreferences(userId, prefs);
    await saveTaps(userId, { ...taps, swapped: [] });
  }),

  "GET /address": route("member", ({ user }) => getAddress(user.id)),
  /** wrong names the fields that need fixing. Nothing was stored unless it is empty */
  "POST /address": route("member", async ({ user, body }): Promise<{ wrong: AddressField[] }> => {
    const parsed = parseAddress(body as Record<AddressField, unknown>);
    if ("wrong" in parsed) return { wrong: parsed.wrong };
    // Name only the kind of error, so that the address stays out of the logs
    const saved = await saveAddress(user.id, parsed.address).catch((error: unknown) => {
      throw new Error(`Could not save the address: ${error instanceof Error ? error.name : ""}`);
    });
    if (!saved) throw new Refused(409, "failed");
    return { wrong: [] };
  }),
};
