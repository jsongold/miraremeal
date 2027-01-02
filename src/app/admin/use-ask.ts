"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError } from "@/api/call";
import { shopText } from "@/lib/i18n/shop-ja";
import { loginPath, verifyPath } from "@/lib/next-path";

const t = shopText.form;
const FIELDS: Record<string, string> = { ...t.nutrients, ...shopText.fields, homeMinutes: t.homeMinutes, consumeHours: t.consumeHours };
/** Where to go when the login has run out. Both lead back to the same page */
const GO: Record<string, (page: string) => string> = { login: loginPath, secondStep: verifyPath };

/** The words for what the API said. labels are the names of the fields on the screen */
function wordsFor(error: unknown, labels: Record<string, string>): string {
  if (!(error instanceof ApiError)) return shopText.failed;
  const { fields = [], names = [], count = 0 } = error.details;
  const list = fields.map((f) => labels[f] ?? f).join("、");
  switch (error.code) {
    case "wrong": return t.wrong(list);
    case "incomplete": return t.incomplete(list);
    case "ordered": return t.orderedCount(count);
    case "gone": case "notFound": return t.gone;
    case "changed": return t.changed;
    case "cutoffLate": return shopText.plans.cutoffLate;
    case "temperatureWrong": case "shortLived": return shopText.plans[error.code](names.join("、"));
    default: return shopText.failed;
  }
}

export type Result = { ok: boolean; message: string };
/**
 * Runs a request and shows the screen again with what changed. work returns what to say when it went well.
 * words has what to say for a code, where it is not the same as for dishes
 */
export function useAsk(labels = FIELDS, words: Record<string, string> = {}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const ask = (work: () => Promise<string | void>) => start(async () => {
    try {
      setResult({ ok: true, message: (await work()) ?? "" });
      router.refresh();
    } catch (error) {
      const go = error instanceof ApiError ? GO[error.code] : undefined;
      if (go) router.push(go(location.pathname + location.search)); else setResult({ ok: false, message: (error instanceof ApiError && words[error.code]) || wordsFor(error, labels) });
    }
  });
  return { ask, pending, result, setResult };
}
