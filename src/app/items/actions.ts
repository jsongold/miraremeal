"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser, startGuest } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { needsRegistration } from "@/lib/registration";
import { setLike } from "@/lib/saved";
import { getStrategies } from "@/lib/settings";

/** Likes a dish or takes the like back. Returns a message to show only when it fails */
export async function likeItem(menuId: string, liked: boolean): Promise<string | null> {
  const failed = (await getMessages()).orders.saveFailed;
  if (!isId(menuId) || typeof liked !== "boolean") return failed;
  const user = await getUser();
  const { registration } = await getStrategies();
  if (!user?.email && (needsRegistration(registration, "open") || (liked && needsRegistration(registration, "save")))) {
    redirect("/login");
  }
  if (!user && !liked) return null;
  try {
    const { id } = user ?? (await startGuest());
    if (!(await setLike(id, menuId, liked))) return failed;
  } catch (error) {
    console.error(error);
    return failed;
  }
  refresh();
  return null;
}
