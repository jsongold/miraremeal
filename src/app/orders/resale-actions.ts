"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { isId } from "@/lib/ids";
import { offerRight, type ResaleFailure, withdraw } from "@/lib/resale";

/** Offers the user's dish to others, or takes it back. Returns why not, or null */
export async function changeResale(rightId: string, offer: boolean): Promise<ResaleFailure | null> {
  const user = await getUser();
  if (!user?.email) redirect("/login");
  if (!isId(rightId)) return "gone";
  const failure = await (offer ? offerRight : withdraw)(user.id, rightId);
  refresh();
  return failure;
}
