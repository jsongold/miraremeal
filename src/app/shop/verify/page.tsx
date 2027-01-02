import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { create } from "qrcode";
import { read } from "@/api/page";
import { shopText } from "@/lib/i18n/shop-ja";
import { QrCode } from "@/components/qr-code";
import styles from "../shop.module.css";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: shopText.verify.title };

export default async function VerifyPage() {
  const step = await read("GET /second-step");
  if (step.passed) redirect(step.home);
  const { setup, devCode } = step;
  const t = shopText.verify;
  return (
    <main className={styles.verify}>
      <h1>{t.title}</h1>
      <p>{setup ? t.setup : t.enter}</p>
      {setup && (
        <>
          <QrCode qr={create(setup.uri, {})} label={t.setup} />
          <p className="muted">{t.manual}<br /><code>{setup.key}</code></p>
        </>
      )}
      <VerifyForm />
      {devCode && <p className="muted">{t.dev(devCode)}</p>}
    </main>
  );
}
