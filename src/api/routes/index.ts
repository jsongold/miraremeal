import "server-only";
import { listAllergens } from "@/lib/preferences";
import { route } from "../route";
import { localeOf } from "../values";
import { accountRoutes } from "./account";
import { batchRoutes } from "./batch";
import { dishRoutes } from "./dishes";
import { buyerRoutes } from "./buyer";
import { inboxRoutes } from "./inbox";
import { operatorRoutes } from "./operator";
import { orderRoutes } from "./orders";
import { resaleRoutes } from "./resale";
import { secondStepRoutes } from "./second-step";
import { shopRoutes } from "./shop";
import { shopSettingRoutes } from "./shop-settings";

// Everything the screens and the apps can ask for. The rules themselves are in src/lib.
// Installed apps stay old for a while, so add to an answer but do not remove from it.

export const routes = {
  "GET /allergens": route("anyone", ({ query }) => listAllergens(localeOf(query))),
  ...accountRoutes,
  ...buyerRoutes,
  ...inboxRoutes,
  ...orderRoutes,
  ...shopRoutes,
  ...dishRoutes,
  ...shopSettingRoutes,
  ...resaleRoutes,
  ...secondStepRoutes,
  ...operatorRoutes,
  ...batchRoutes,
};
export type Routes = typeof routes;
