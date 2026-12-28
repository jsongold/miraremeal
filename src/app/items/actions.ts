"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser, startGuest } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { MAX_SERVINGS } from "@/lib/options";
import { pick, unpick } from "@/lib/order-draft";
import { needsRegistration } from "@/lib/registration";
import { getStrategies } from "@/lib/settings";

/** Adds one serving to the order, waiting for a day, or takes one out. Returns a message to show only when it fails */
export async function pickItem(menuId: string, add: boolean): Promise<string | null> {
  const m = await getMessages();
  if (!isId(menuId) || typeof add !== "boolean") return m.orders.saveFailed;
  const user = await getUser();
  const { registration } = await getStrategies();
  if (!user?.email && (needsRegistration(registration, "open") || (add && needsRegistration(registration, "save")))) {
    redirect("/login");
  }
  if (!user && !add) return null;
  let failure;
  try {
    const { id } = user ?? (await startGuest());
    failure = add ? await pick(id, menuId) : await unpick(id, menuId);
  } catch (error) {
    console.error(error);
    return m.orders.saveFailed;
  }
  refresh();
  return failure === "full" ? m.search.full(MAX_SERVINGS) : failure && m.orders.saveFailed;
}
