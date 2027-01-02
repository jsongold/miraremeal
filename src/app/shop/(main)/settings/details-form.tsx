"use client";

import { useState, useTransition } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import type { ShopDetails } from "@/lib/shop";
import { type Result, saveDetails } from "../../actions";
import styles from "../../shop.module.css";

const t = shopText.settings;

export function DetailsForm({ details }: { details: ShopDetails }) {
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(details).map(([k, v]) => [k, String(v ?? "")])) as Record<keyof ShopDetails, string>);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const input = (name: keyof ShopDetails) => (
    <label className={styles.field}>{t[name]}
      <input name={name} value={values[name]} maxLength={200} onChange={(event) => setValues({ ...values, [name]: event.target.value })} /></label>
  );
  const here = () => navigator.geolocation.getCurrentPosition(
    ({ coords }) => setValues((v) => ({ ...v, latitude: coords.latitude.toFixed(5), longitude: coords.longitude.toFixed(5) })),
    () => setResult({ ok: false, message: t.hereFailed }));
  return (
    <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      start(async () => setResult(await saveDetails({ ok: true }, form).catch(() => ({ ok: false, message: shopText.failed }))));
    }}>
      <fieldset>{(["name", "address", "contact", "invoiceNumber"] as const).map((name) => <div key={name}>{input(name)}</div>)}</fieldset>
      <fieldset>
        <legend>{t.place}</legend>
        <div className={styles.grid}>{input("latitude")}{input("longitude")}</div>
        <button type="button" className="chip" onClick={here}>{t.here}</button>
      </fieldset>
      <footer className={styles.saveBar}>
        <p className={result && !result.ok ? "error" : "muted"} role="status">{result?.message}</p>
        <button className={styles.dark} disabled={pending}>{shopText.save}</button>
      </footer>
    </form>
  );
}
