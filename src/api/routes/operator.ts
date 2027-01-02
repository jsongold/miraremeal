import "server-only";
import { replyTo, listInquiries } from "@/lib/inquiries";
import { addStop, askRefund, askShopAmount, decide, findOrder, getReceived, liftStop, listAdjustments, listStops, listTargets, recordReceived, SCOPES } from "@/lib/operator";
import { gateway } from "@/lib/payments/gateway";
import { listDue, payOut } from "@/lib/sales";
import { invalid, Refused, route } from "../route";
import { id, text } from "../values";

const MAX_AMOUNT = 1_000_000;
const must = (ok: boolean, code = "gone") => { if (!ok) throw new Refused(409, code); };
const judge = (approve: boolean) => route("operator", async ({ user, params }) => {
  const result = await decide(user.id, id(params.id), approve);
  must(result === "done", result);
});

/** What the operator does by hand. People are only shown by order number */
export const operatorRoutes = {
  /** number looks up one order as well */
  "GET /operator": route("operator", async ({ user, query }) => {
    const number = (query.get("number") ?? "").normalize("NFKC").trim().toUpperCase();
    const [inquiries, stops, targets, asked, due, dishes, received] = await Promise.all([
      listInquiries(null), listStops(), listTargets(), listAdjustments(user.id), listDue(),
      number ? findOrder(number) : [], number ? getReceived(number) : null,
    ]);
    return { inquiries, stops, targets, asked, due, order: { number, dishes, received }, isMock: gateway().isMock };
  }),
  "POST /operator/inquiries/:id/reply": route("operator", ({ user, params, body }) => replyTo(user.id, id(params.id), text(body.reply, 1000))),
  "POST /operator/stops": route("operator", async ({ user, body }) => {
    const scope = SCOPES.find((s) => s === body.scope);
    if (!scope) throw invalid();
    must(await addStop(user.id, scope, text(body.target, 100), text(body.reason, 500)));
  }),
  "POST /operator/stops/:id/lift": route("operator", ({ user, params }) => liftStop(user.id, id(params.id))),
  /** Money moves only after another operator has approved */
  "POST /operator/rights/:id/refund": route("operator", async ({ user, params, body }) => must(await askRefund(user.id, id(params.id), text(body.reason, 500)))),
  /** A negative amount takes money back */
  "POST /operator/shops/:id/amount": route("operator", async ({ user, params, body: { amount, reason } }) => {
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(Number(amount)) > MAX_AMOUNT) throw invalid();
    must(await askShopAmount(user.id, id(params.id), Number(amount), text(reason, 500)));
  }),
  "POST /operator/adjustments/:id/approve": judge(true),
  "POST /operator/adjustments/:id/reject": judge(false),
  "POST /operator/received": route("operator", async ({ user, body }) => {
    const method = (["cash", "transfer"] as const).find((m) => m === body.method);
    if (!method) throw invalid();
    must(await recordReceived(user.id, text(body.number, 12), method));
  }),
  "POST /operator/shops/:id/payout": route("operator", async ({ params }) => must((await payOut(id(params.id))) > 0, "nothing")),
};
