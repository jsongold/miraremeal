"use client";

import { useActionState } from "react";
import { ADDRESS_FIELDS, ADDRESS_MAX, type Address } from "@/lib/address-fields";
import { useMessages } from "@/lib/i18n/client";
import styles from "@/app/login/login.module.css";
import { type AddressState, submitAddress } from "./actions";

const INPUTS = {
  name: { autoComplete: "name" },
  postalCode: { autoComplete: "postal-code", inputMode: "numeric" },
  address: { autoComplete: "street-address" },
  building: { autoComplete: "address-line2" },
  phone: { autoComplete: "tel", type: "tel" },
} as const;

export function AddressForm({ address, plan }: { address: Address | null; plan: string | null }) {
  const m = useMessages().address;
  const [state, action, pending] = useActionState<AddressState, FormData>(submitAddress, {
    values: address ?? { name: "", postalCode: "", address: "", building: "", phone: "" }, wrong: [], failed: false,
  });
  return (
    <form className={styles.form} action={action} noValidate>
      {plan && <input type="hidden" name="plan" value={plan} />}
      {ADDRESS_FIELDS.map((field) => {
        const wrong = state.wrong.includes(field);
        return (
          <div key={field} className={styles.field}>
            <label className="muted" htmlFor={field}>{m.fields[field]}</label>
            <input className={styles.input} id={field} name={field} {...INPUTS[field]} maxLength={ADDRESS_MAX[field]}
              required={field !== "building"} defaultValue={state.values[field]} aria-invalid={wrong}
              aria-describedby={wrong ? `${field}-error` : undefined} />
            {wrong && <p className="error" id={`${field}-error`} role="alert">{m.errors[field]}</p>}
          </div>
        );
      })}
      <p className="muted">{m.use}</p>
      {state.failed && <p className="error" role="alert">{m.failed}</p>}
      <button className="button" disabled={pending}>{plan ? m.saveAndReview : m.save}</button>
    </form>
  );
}
