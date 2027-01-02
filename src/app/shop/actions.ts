"use server";

import { redirect } from "next/navigation";
import { getUser, rememberSecondStep, signOut } from "@/lib/auth";
import { shopText as t } from "@/lib/i18n/shop-ja";
import { isOperator } from "@/lib/operator";
import { checkCode } from "@/lib/second-factor";
import { getShopOf } from "@/lib/shop";

export type Result = { ok: true; message?: string } | { ok: false; message: string };

export async function verify(_last: Result, form: FormData): Promise<Result> {
  const user = await getUser();
  const runsShop = user?.email ? (await getShopOf(user.id)) !== null : false;
  if (!user?.email || !(runsShop || (await isOperator(user.id)))) redirect("/login");
  const result = await checkCode(user.id, String(form.get("code") ?? "").normalize("NFKC").replace(/\s/g, ""));
  if (result !== "ok") return { ok: false, message: t.verify[result] };
  await rememberSecondStep(user.id);
  redirect(runsShop ? "/shop/dishes" : "/operator");
}

export async function logOut(): Promise<void> {
  await signOut();
  redirect("/login");
}
