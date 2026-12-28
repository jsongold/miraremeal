"use server";

import { redirect } from "next/navigation";
import { isId } from "@/app/chat/ids";
import { getUser } from "@/lib/auth";
import { getMessages } from "@/lib/i18n/server";
import { repricePlan } from "@/lib/proposals";

/** 今の価格と品で新しい版を作り、その版で確認し直す。失敗したときだけ、画面に出す文を返す */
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
