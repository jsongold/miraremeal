"use client";

import { useState, useTransition } from "react";
import { MealImage } from "@/components/cards/meal-row";
import { suggestAllergens } from "@/lib/dish-chat";
import { DATE_TYPES, type Dish, KINDS, LEVELS, NUTRIENTS, ROLES, STORAGES } from "@/lib/dish-fields";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Allergen } from "@/lib/types";
import { type Result, saveDish, uploadPhoto } from "../../../actions";
import styles from "../../../shop.module.css";

const t = shopText.form;
const PHOTO_WIDTH = 1200;

/** Makes the picture small enough to store, and leaves out where it was taken */
async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_WIDTH / picture.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))), "image/jpeg", 0.8));
}

export function DishForm({ dish, allergens }: { dish: Dish; allergens: Allergen[] }) {
  const [image, setImage] = useState(dish.image);
  const [ingredients, setIngredients] = useState(dish.ingredients ?? "");
  const [chosen, setChosen] = useState(dish.allergens);
  const [confirmed, setConfirmed] = useState(dish.allergensConfirmed);
  const [cooking, setCooking] = useState(dish.needsCooking);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const hints = allergens.filter((a) => !chosen.includes(a.id) && suggestAllergens(ingredients, allergens).includes(a.id));

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").normalize("NFKC").trim();
    const number = (name: string) => (text(name) === "" ? null : Number(text(name)));
    start(async () => {
      const input = {
        name: String(form.get("name") ?? ""), kind: text("kind") || null, level: number("level"), role: text("role") || null,
        price: number("price"), grams: number("grams"), dailyCount: number("dailyCount"),
        ...(image === dish.image ? {} : { image }),
        ingredients, allergens: chosen, allergensConfirmed: confirmed,
        ...Object.fromEntries(NUTRIENTS.map((n) => [n, number(n)])), measured: NUTRIENTS.filter((n) => form.get(`${n}-basis`) === "measured"),
        storageId: text("storageId") || null, dateType: text("dateType"), homeMinutes: number("homeMinutes") ?? 0, consumeHours: number("consumeHours"),
        needsCooking: cooking, cookingSteps: String(form.get("cookingSteps") ?? "").split("\n"),
      };
      setResult(await saveDish(dish.id, input).catch(() => ({ ok: false, message: shopText.failed })));
    });
  };
  const choose = (file: File | undefined) => file && start(async () => {
    const form = new FormData();
    const address = await shrink(file).then((blob) => { form.set("photo", blob); return uploadPhoto(form); }).catch(() => null);
    if (address) setImage(address); else setResult({ ok: false, message: t.photoFailed });
  });
  const select = (name: "kind" | "level" | "role" | "storageId", label: string, options: readonly (string | number)[], names: Record<string, string>) => (
    <label className={styles.field}>{label}
      <select name={name} defaultValue={dish[name] ?? ""}>
        <option value="">{t.choose}</option>
        {options.map((o) => <option key={o} value={o}>{names[o]}</option>)}
      </select>
    </label>
  );
  const number = (name: "price" | "grams" | "dailyCount" | "homeMinutes" | "consumeHours", label: string) => (
    <label className={styles.field}>{label}<input name={name} inputMode="numeric" defaultValue={dish[name] ?? ""} /></label>
  );
  const toggle = (id: string) => {
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    setConfirmed(false);
  };
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <fieldset>
        <legend>{t.basics}</legend>
        <div className={styles.photo}>
          <MealImage src={image} width={144} />
          <label className="chip">{t.choosePhoto}<input type="file" accept="image/*" onChange={(event) => choose(event.target.files?.[0])} /></label>
        </div>
        <label className={styles.field}>{shopText.fields.name}<input name="name" defaultValue={dish.name} maxLength={40} required /></label>
        <div className={styles.grid}>
          {number("price", shopText.fields.price)}{number("dailyCount", shopText.fields.dailyCount)}{number("grams", shopText.fields.grams)}
          {select("kind", shopText.fields.kind, KINDS, t.kinds)}{select("level", shopText.fields.level, LEVELS, t.levels)}
          {select("role", shopText.fields.role, ROLES, t.roles)}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.safety}</legend>
        <label className={styles.field}>{shopText.fields.ingredients}
          <textarea rows={3} maxLength={1000} value={ingredients} onChange={(event) => { setIngredients(event.target.value); setConfirmed(false); }} /></label>
        {hints.length > 0 && <p className={styles.notice} role="status">{t.suggested(hints.map((a) => a.name).join("、"))}</p>}
        {[true, false].map((required) => (
          <div key={String(required)} role="group" aria-label={required ? t.required : t.others}>
            <p className="muted">{required ? t.required : t.others}</p>
            <div className={styles.chips}>
              {allergens.filter((a) => a.required === required).map((a) => (
                <button key={a.id} type="button" className="chip" aria-pressed={chosen.includes(a.id)} onClick={() => toggle(a.id)}>{a.name}</button>
              ))}
            </div>
          </div>
        ))}
        <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />{t.confirm}</label>
      </fieldset>
      <fieldset>
        <legend>{t.nutrition}</legend>
        <div className={styles.grid}>
          {NUTRIENTS.map((n) => (
            <div key={n} className={styles.field}>
              <label htmlFor={n}>{t.nutrients[n]}</label>
              <div className={styles.pair}>
                <input id={n} name={n} inputMode="decimal" defaultValue={dish[n] ?? ""} />
                <select name={`${n}-basis`} aria-label={t.nutrients[n]} defaultValue={dish.measured.includes(n) ? "measured" : "estimated"}>
                  <option value="estimated">{t.estimated}</option><option value="measured">{t.measured}</option>
                </select>
              </div>
            </div>
          ))}
        </div>
        <p className="muted">{t.estimatedNote}</p>
      </fieldset>
      <fieldset>
        <legend>{t.keeping}</legend>
        <div className={styles.grid}>
          {select("storageId", shopText.fields.storageId, STORAGES, t.storages)}
          <label className={styles.field}>{t.dateType}
            <select name="dateType" defaultValue={dish.dateType}>{DATE_TYPES.map((d) => <option key={d} value={d}>{t.dateTypes[d]}</option>)}</select></label>
          {number("consumeHours", t.consumeHours)}{number("homeMinutes", t.homeMinutes)}
        </div>
        <label className={styles.check}><input type="checkbox" checked={cooking} onChange={(event) => setCooking(event.target.checked)} />{t.needsCooking}</label>
        <label className={styles.field}>{t.steps}<textarea name="cookingSteps" rows={3} defaultValue={dish.cookingSteps.join("\n")} /></label>
      </fieldset>
      <footer className={styles.saveBar}>
        <p className={result && !result.ok ? "error" : "muted"} role="status">{result?.message ?? t.ordered}</p>
        <button className={styles.dark} disabled={pending}>{shopText.save}</button>
      </footer>
    </form>
  );
}
