import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { create } from "qrcode";
import { getUser, isDevLogin, passedSecondStep } from "@/lib/auth";
import { shopText } from "@/lib/i18n/shop-ja";
import { getSecret, getSetupSecret } from "@/lib/second-factor";
import { isOperator } from "@/lib/operator";
import { getShopOf } from "@/lib/shop";
import { base32, codeAt, stepOf } from "@/lib/totp";
import { QrCode } from "@/components/qr-code";
import styles from "../shop.module.css";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: shopText.verify.title };

export default async function VerifyPage() {
  const user = await getUser();
  if (!user?.email) redirect("/login");
  const runsShop = (await getShopOf(user.id)) !== null;
  if (!runsShop && !(await isOperator(user.id))) redirect("/me");
  if (await passedSecondStep(user.id)) redirect(runsShop ? "/shop/dishes" : "/operator");
  const t = shopText.verify;
  const setup = await getSetupSecret(user.id);
  const secret = isDevLogin() ? await getSecret(user.id) : null;
  return (
    <main className={styles.verify}>
      <h1>{t.title}</h1>
      <p>{setup ? t.setup : t.enter}</p>
      {setup && (
        <>
          <QrCode qr={create(`otpauth://totp/MiraReMeal:${encodeURIComponent(user.email)}?secret=${base32(setup)}&issuer=MiraReMeal`, {})} label={t.setup} />
          <p className="muted">{t.manual}<br /><code>{base32(setup)}</code></p>
        </>
      )}
      <VerifyForm />
      {secret && <p className="muted">{t.dev(codeAt(secret, stepOf(new Date())))}</p>}
    </main>
  );
}
