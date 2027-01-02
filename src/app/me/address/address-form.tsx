"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { ApiError } from "@/api/call";
import { send } from "@/api/client";
import { ADDRESS_FIELDS, ADDRESS_MAX, type Address, type AddressField } from "@/lib/address-fields";
import { useMessages } from "@/lib/i18n/client";
import { loginPath } from "@/lib/next-path";
import styles from "@/app/login/login.module.css";

type AddressState = { values: Address; wrong: AddressField[]; failed: boolean };

const INPUTS = {
  name: { autoComplete: "name" },
  postalCode: { autoComplete: "postal-code", inputMode: "numeric" },
  address: { autoComplete: "street-address" },
  building: { autoComplete: "address-line2" },
  phone: { autoComplete: "tel", type: "tel" },
} as const;

export function AddressForm({ address, plan }: { address: Address | null; plan: string | null }) {
  const m = useMessages().address;
  const router = useRouter();
  async function submit(before: AddressState, form: FormData): Promise<AddressState> {
    const values = Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, String(form.get(field) ?? "")])) as Address;
    try {
      const { wrong } = await send("POST /address", { body: values });
      if (wrong.length > 0) return { values, wrong, failed: false };
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "login")) return { values, wrong: [], failed: true };
      router.push(plan ? `/login?plan=${plan}` : loginPath("/me/address"));
      return { ...before, values };
    }
    router.push(plan ? `/checkout/${plan}` : "/me");
    router.refresh();
    return { values, wrong: [], failed: false };
  }
  const [state, action, pending] = useActionState<AddressState, FormData>(submit, {
    values: address ?? { name: "", postalCode: "", address: "", building: "", phone: "" }, wrong: [], failed: false,
  });
  return (
    <form className={styles.form} action={action} noValidate>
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
