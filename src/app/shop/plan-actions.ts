"use server";

import { refresh } from "next/cache";
import { addDays } from "@/lib/dates";
import { listDishes } from "@/lib/dishes";
import { shopText as t } from "@/lib/i18n/shop-ja";
import { isId } from "@/lib/ids";
import { parsePlan } from "@/lib/plan-fields";
import { addClosure, listFees, removeClosure, saveFee, savePlan, setPlanStatus } from "@/lib/plans";
import { requireShop } from "@/lib/shop";
import type { Result } from "./actions";

const fail = (message: string): Result => ({ ok: false, message });
const done = (): Result => { refresh(); return { ok: true, message: t.saved }; };

export async function savePlanAction(id: string | null, input: unknown): Promise<Result> {
  const shop = await requireShop();
  const parsed = parsePlan(input, await listDishes(shop.providerId));
  if ("wrong" in parsed) return fail(t.plans.wrong(parsed.wrong.map((f) => t.plans[f as "name"]).join("、")));
  if ("problem" in parsed) return fail(parsed.problem === "cutoffLate" ? t.plans.cutoffLate : t.plans[parsed.problem](parsed.names.join("、")));
  if ((id !== null && !isId(id)) || !(await savePlan(shop, id, parsed.plan))) return fail(t.failed);
  return done();
}

export async function changePlan(id: string, status: "active" | "stopped" | "deleted"): Promise<Result> {
  const shop = await requireShop();
  if (!isId(id) || !["active", "stopped", "deleted"].includes(status) || !(await setPlanStatus(shop, id, status))) return fail(t.failed);
  return done();
}

export async function saveFees(_last: Result | null, form: FormData): Promise<Result> {
  const shop = await requireShop();
  const fees = (await listFees(shop.providerId)).map(({ areaId, name }) => {
    const text = String(form.get(areaId) ?? "").normalize("NFKC").trim();
    return { areaId, name, fee: text === "" ? null : Number(text) };
  });
  const wrong = fees.filter(({ fee }) => fee !== null && !(Number.isInteger(fee) && fee >= 0 && fee <= 10_000));
  if (wrong.length > 0) return fail(t.plans.wrong(wrong.map((f) => t.plans.fee(f.name)).join("、")));
  for (const { areaId, fee } of fees) await saveFee(shop, areaId, fee);
  return done();
}

const isDate = (text: string) => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && addDays(text, 0) === text;
export async function closeShop(_last: Result | null, form: FormData): Promise<Result> {
  const shop = await requireShop();
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") || from);
  if (!isDate(from) || !isDate(to) || from > to) return fail(t.plans.closureWrong);
  await addClosure(shop, from, to);
  return done();
}

export async function openShop(id: string): Promise<Result> {
  const shop = await requireShop();
  if (isId(id)) await removeClosure(shop, id);
  return done();
}
