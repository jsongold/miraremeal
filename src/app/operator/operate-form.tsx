"use client";

import { useActionState } from "react";
import shop from "../shop/shop.module.css";
import { operate, type Result } from "./actions";

/** A form for one thing the operator does, with its result below */
export function OperateForm({ action, id, children }: { action: string; id?: string; children: React.ReactNode }) {
  const [result, run, pending] = useActionState<Result, FormData>(operate, null);
  return (
    <form action={run} className={shop.stack} aria-busy={pending}>
      <input type="hidden" name="do" value={action} />
      {id && <input type="hidden" name="id" value={id} />}
      {children}
      {result && <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p>}
    </form>
  );
}
