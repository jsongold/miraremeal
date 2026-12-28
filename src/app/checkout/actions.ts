"use server";

import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { repricePlan } from "@/lib/proposals";

/** Makes a new version with the current prices and dishes and reviews that one. Returns a message to show only when it fails */
export async function reprice(proposalId: string): Promise<string | null> {
  const m = (await getMessages()).checkout;
  const user = await getUser();
  if (!isId(proposalId)) return m.stale;
  if (!user?.email) redirect(`/login?plan=${proposalId}`);
  let next: string | null;
  try {
    next = await repricePlan(user.id, proposalId);
  } catch (error) {
    console.error(error);
    return m.failed;
  }
  if (!next) return m.stale;
  redirect(`/checkout/${next}`);
}
