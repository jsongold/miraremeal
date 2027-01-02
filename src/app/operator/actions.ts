"use server";

import { refresh } from "next/cache";
import { operatorText as t } from "@/lib/i18n/operator-ja";
import { isId } from "@/lib/ids";
import { replyTo } from "@/lib/inquiries";
import { addStop, askRefund, askShopAmount, decide, liftStop, recordReceived, requireOperator, SCOPES } from "@/lib/operator";
import { payOut } from "@/lib/sales";

export type Result = { ok: boolean; message: string } | null;
const say = (ok: boolean, message: string = ok ? t.done : t.gone): Result => { refresh(); return { ok, message }; };
const text = (form: FormData, name: string, max = 500) => String(form.get(name) ?? "").trim().slice(0, max);
const MAX_AMOUNT = 1_000_000;

/** Every button of the operator screen. Each one checks the operator again */
export async function operate(_last: Result, form: FormData): Promise<Result> {
  const operator = await requireOperator();
  const [id, reason] = [text(form, "id"), text(form, "reason")];
  switch (form.get("do")) {
    case "reply": {
      const reply = text(form, "reply", 1000);
      if (!isId(id) || !reply) return say(false, t.wrong);
      await replyTo(operator, id, reply);
      return say(true);
    }
    case "stop": {
      const [scope, target] = text(form, "target").split(" ");
      const known = SCOPES.find((s) => s === scope);
      if (!known || !target || !reason) return say(false, t.wrong);
      return say(await addStop(operator, known, target, reason));
    }
    case "lift":
      if (!isId(id)) return say(false);
      await liftStop(operator, id);
      return say(true);
    case "refund":
      return !isId(id) || !reason ? say(false, t.wrong) : say(await askRefund(operator, id, reason));
    case "shop": {
      const amount = Number(text(form, "amount").normalize("NFKC"));
      if (!isId(id) || !reason || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_AMOUNT) return say(false, t.wrong);
      return say(await askShopAmount(operator, id, amount, reason));
    }
    case "approve": case "reject": {
      const result = isId(id) ? await decide(operator, id, form.get("do") === "approve") : "gone";
      return result === "done" ? say(true) : say(false, result === "own" ? t.money.own : t.gone);
    }
    case "received": {
      const method = (["cash", "transfer"] as const).find((m) => m === form.get("method"));
      return method ? say(await recordReceived(operator, text(form, "number"), method)) : say(false, t.wrong);
    }
    case "payout":
      return isId(id) && (await payOut(id)) > 0 ? say(true) : say(false, t.payouts.nothing);
    default:
      return say(false, t.wrong);
  }
}
