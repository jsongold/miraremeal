"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser, startGuest } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { getPickedMenus, unpick } from "@/lib/order-draft";
import { needsRegistration } from "@/lib/registration";
import * as saved from "@/lib/saved";
import { getStrategies } from "@/lib/settings";

/**
 * Puts a dish in the order, waiting for a day, or takes it out wherever it is. Returns a message to show only when it fails.
 * A dish that is already in the order, maybe with a day, is left as it is.
 */
export async function saveItem(menuId: string, save: boolean): Promise<string | null> {
  const failed = (await getMessages()).orders.saveFailed;
  if (!isId(menuId) || typeof save !== "boolean") return failed;
  const user = await getUser();
  const { registration } = await getStrategies();
  if (!user?.email && (needsRegistration(registration, "open") || (save && needsRegistration(registration, "save")))) {
    redirect("/login");
  }
  if (!user && !save) return null;
  try {
    const { id } = user ?? (await startGuest());
    if (!save) await unpick(id, menuId);
    else if (!(await getPickedMenus(id)).some((dish) => dish.menuId === menuId) && !(await saved.saveItem(id, menuId, true))) return failed;
  } catch (error) {
    console.error(error);
    return failed;
  }
  refresh();
  return null;
}
