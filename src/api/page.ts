import "server-only";
import { headers } from "next/headers";
import { forbidden, notFound, redirect } from "next/navigation";
import { loginPath, pagePath, verifyPath } from "@/lib/next-path";
import { type Answer, ApiError, type Key, type Options, readAnswer, toRequest } from "./call";
import { handle } from "./handle";

/** Asks the API while a page is drawn, as the person who opened it. Same request and answer as from outside, without the way over the network */
export async function read<K extends Key & `GET ${string}`>(key: K, options?: Options): Promise<Answer<K>> {
  const { url, init } = toRequest(key, options);
  const sent = await headers();
  const cookie = sent.get("cookie") ?? "";
  const response = await handle(new Request(new URL(url, "http://page.internal"), { ...init, headers: { cookie } }));
  try {
    return await readAnswer<K>(response);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const page = pagePath(sent.get("x-page")) ?? "/me";
    if (error.code === "login") redirect(loginPath(page));
    if (error.code === "notShop" || error.code === "notOperator") forbidden();
    if (error.code === "secondStep") redirect(verifyPath(page));
    if (error.status === 404 || error.status === 400) notFound();
    throw error;
  }
}
