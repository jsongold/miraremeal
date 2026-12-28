"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser, startGuest } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { needsRegistration } from "@/lib/registration";
import * as saved from "@/lib/saved";
import { getStrategies } from "@/lib/settings";

/** Saves or unsaves an item. Returns a message to show only when it fails */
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
    if (!(await saved.saveItem(id, menuId, save))) return failed;
  } catch (error) {
    console.error(error);
    return failed;
  }
  refresh();
  return null;
}
