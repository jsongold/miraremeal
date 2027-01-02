"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { type Dish, STORAGES } from "@/lib/dish-fields";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Plan, PlanFields } from "@/lib/plan-fields";
import type { Result } from "../../actions";
import { changePlan, savePlanAction } from "../../plan-actions";
import styles from "../../shop.module.css";

const t = shopText.plans;
type Choice = Pick<Dish, "id" | "name" | "storageId">;
const NEW: PlanFields = {
  name: "", method: "pickup", weekdays: [0, 1, 2, 3, 4], startTime: "11:00", windowMinutes: 180, cutoffDays: 3, cutoffTime: "18:00",
  place: null, temperature: null, menuIds: [],
};
const endOf = ({ startTime, windowMinutes }: PlanFields) => {
  const end = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3)) + windowMinutes;
  return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
};

function PlanForm({ plan, dishes, onClose }: { plan: Plan | null; dishes: Choice[]; onClose: () => void }) {
  const [values, setValues] = useState<PlanFields>(plan ?? NEW);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const set = (change: Partial<PlanFields>) => setValues((v) => ({ ...v, ...change }));
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const delivery = values.method === "delivery";
  const fits = (d: Choice) => !delivery || d.storageId === values.temperature;
  const number = (name: "windowMinutes" | "cutoffDays") => (
    <label className={styles.field}>{t[name]}
      <input type="number" min={0} value={Number.isNaN(values[name]) ? "" : values[name]} onChange={(e) => set({ [name]: e.target.valueAsNumber })} /></label>
  );
  const time = (name: "startTime" | "cutoffTime") => (
    <label className={styles.field}>{t[name]}<input type="time" value={values[name]} onChange={(e) => set({ [name]: e.target.value })} /></label>
  );
  return (
    <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      // Dishes of another temperature are hidden, so they are not sent either
      const menuIds = dishes.filter((d) => fits(d) && values.menuIds.includes(d.id)).map((d) => d.id);
      start(async () => {
        const result = await savePlanAction(plan?.id ?? null, { ...values, menuIds }).catch(() => ({ ok: false as const, message: shopText.failed }));
        if (result.ok) onClose(); else setError(result.message);
      });
    }}>
      <fieldset>
        <legend>{plan?.name ?? t.new}</legend>
        <label className={styles.field}>{t.name}<input value={values.name} maxLength={40} required onChange={(e) => set({ name: e.target.value })} /></label>
        <div role="group" aria-label={t.method} className={styles.chips}>
          {(["pickup", "delivery"] as const).map((method) => (
            <button key={method} type="button" className="chip" aria-pressed={values.method === method}
              onClick={() => set({ method, temperature: method === "delivery" ? "chilled" : null })}>{t.methods[method]}</button>
          ))}
        </div>
        <div role="group" aria-label={t.weekdays} className={styles.chips}>
          {t.days.map((day, i) => (
            <button key={day} type="button" className="chip" aria-pressed={values.weekdays.includes(i)}
              onClick={() => set({ weekdays: toggle(values.weekdays, i) })}>{day}</button>
          ))}
        </div>
        <div className={styles.grid}>{time("startTime")}{number("windowMinutes")}{number("cutoffDays")}{time("cutoffTime")}
          {delivery ? (
            <label className={styles.field}>{t.temperature}
              <select value={values.temperature ?? ""} onChange={(e) => set({ temperature: e.target.value as PlanFields["temperature"] })}>
                {STORAGES.map((s) => <option key={s} value={s}>{shopText.form.storages[s]}</option>)}</select></label>
          ) : (
            <label className={styles.field}>{t.place}<input value={values.place ?? ""} maxLength={200} onChange={(e) => set({ place: e.target.value })} /></label>
          )}
        </div>
        <div role="group" aria-label={t.menuIds}>
          <p className="muted">{t.menuIds}{delivery && `　${t.temperatureNote}`}</p>
          <div className={styles.chips}>
            {dishes.filter(fits).map((d) => (
              <button key={d.id} type="button" className="chip" aria-pressed={values.menuIds.includes(d.id)}
                onClick={() => set({ menuIds: toggle(values.menuIds, d.id) })}>{d.name}</button>
            ))}
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className={styles.actions}>
          <button className={styles.dark} disabled={pending}>{shopText.save}</button>
          <button type="button" onClick={onClose}>{shopText.cancel}</button>
        </div>
      </fieldset>
    </form>
  );
}

export function Plans({ plans, dishes }: { plans: Plan[]; dishes: Choice[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const change = (id: string, status: "active" | "stopped" | "deleted") => start(async () => {
    const result: Result = await changePlan(id, status).catch(() => ({ ok: false, message: shopText.failed }));
    setError(result.ok ? "" : result.message);
  });
  return (
    <section>
      <ul className={styles.rows}>
        {plans.map((plan) => open === plan.id ? (
          <li key={plan.id}><PlanForm plan={plan} dishes={dishes} onClose={() => setOpen(null)} /></li>
        ) : (
          <li key={plan.id}>
            <span className={styles.grow}>
              <b>{plan.name}</b>
              <small>{t.methods[plan.method]}・{t.summary(plan.weekdays.map((d) => t.days[d]).join(""), plan.startTime, endOf(plan))}</small>
              <small>{t.cutoffText(plan.cutoffDays, plan.cutoffTime)}・{t.dishCount(plan.menuIds.length)}</small>
            </span>
            <span className={styles.status} data-status={plan.status === "active" ? "published" : "stopped"}>{t.status[plan.status]}</span>
            <span className={styles.actions}>
              <button aria-label={`${plan.name} ${t.edit}`} onClick={() => setOpen(plan.id)}>{t.edit}</button>
              <button disabled={pending} aria-label={`${plan.name} ${plan.status === "active" ? t.stop : t.resume}`}
                onClick={() => change(plan.id, plan.status === "active" ? "stopped" : "active")}>{plan.status === "active" ? t.stop : t.resume}</button>
              <button disabled={pending} aria-label={`${plan.name} ${t.remove}`}
                onClick={() => { if (confirm(t.removeAsk)) change(plan.id, "deleted"); }}>{t.remove}</button>
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      {plans.length === 0 && open === null && <p className={styles.notice}>{t.none}</p>}
      {open === "new" ? <PlanForm plan={null} dishes={dishes} onClose={() => setOpen(null)} />
        : <p className={styles.actions}><button className={styles.dark} onClick={() => setOpen("new")}><Icon name="add" />{t.add}</button></p>}
    </section>
  );
}
