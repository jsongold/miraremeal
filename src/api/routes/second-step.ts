import "server-only";
import { isDevLogin, rememberSecondStep } from "@/lib/auth";
import { isOperator } from "@/lib/operator";
import { checkCode, getSecret, getSetupSecret } from "@/lib/second-factor";
import { getShopOf } from "@/lib/shop";
import { base32, codeAt, stepOf } from "@/lib/totp";
import type { User } from "@/lib/types";
import { Refused, route } from "../route";
import { text } from "../values";

/** Where the second step leads. Only people who run a shop or are operators have one */
async function homeOf(user: User): Promise<"/admin/dishes" | "/operator"> {
  if ((await getShopOf(user.id)) !== null) return "/admin/dishes";
  if (await isOperator(user.id)) return "/operator";
  throw new Refused(403, "notShop");
}

export const secondStepRoutes = {
  /** setup is for the authenticator app, until the first right code. devCode is only for local development */
  "GET /second-step": route("member", async ({ user, passedSecondStep }) => {
    const home = await homeOf(user);
    if (passedSecondStep) return { home, passed: true as const };
    const secret = await getSetupSecret(user.id);
    const key = secret && base32(secret);
    const own = isDevLogin() ? await getSecret(user.id) : null;
    return {
      home, passed: false as const, devCode: own && codeAt(own, stepOf(new Date())),
      setup: key && { key, uri: `otpauth://totp/MiraReMeal:${encodeURIComponent(user.email!)}?secret=${key}&issuer=MiraReMeal` },
    };
  }),
  "POST /second-step": route("member", async ({ user, body }) => {
    const home = await homeOf(user);
    const result = await checkCode(user.id, text(body.code, 20).normalize("NFKC").replace(/\s/g, ""));
    if (result !== "ok") throw new Refused(409, result);
    await rememberSecondStep(user.id);
    return { home };
  }),
};
