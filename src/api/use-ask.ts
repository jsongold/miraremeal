"use client";

import { useRouter } from "next/navigation";
import { useMessages } from "@/lib/i18n/client";
import { loginPath } from "@/lib/next-path";
import { type Answer, ApiError, type Key, type Options } from "./call";
import { send } from "./client";

/** What to say for each code of a refusal. failed is for everything else */
type Words = Record<string, unknown> & { failed: string };

let last: Promise<unknown> = Promise.resolve();
/** Sends changes one after another, in the order they were made. Together, the first ones of a new person would each start another guest */
export function sendInTurn<K extends Key & `POST ${string}`>(key: K, options?: Options): Promise<Answer<K>> {
  const sent = last.then(() => send(key, options));
  last = sent.catch(() => {});
  return sent;
}

/**
 * Asks the API to change something and draws the screen again. Returns what to say when it did not work, or null.
 * then goes on to another screen, and login is where to go without one, if not to the login for this page. Call it in a transition.
 */
export function useAsk() {
  const router = useRouter();
  const offline = useMessages().chat.networkError;
  return async (key: Key & `POST ${string}`, options: Options, words: Words, { then, login }: { then?: () => void; login?: string } = {}): Promise<string | null> => {
    try {
      await sendInTurn(key, options);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === "offline") return offline;
      if (error.code === "login") {
        router.push(login ?? loginPath(location.pathname + location.search));
        return null;
      }
      // Something had changed, so show what there is now
      if (error.status === 409) router.refresh();
      const word = words[error.code];
      return typeof word === "string" ? word : words.failed;
    }
    then?.();
    router.refresh();
    return null;
  };
}
