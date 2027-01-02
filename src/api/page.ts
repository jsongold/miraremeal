import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { type Answer, ApiError, type Key, type Options, readAnswer, toRequest } from "./call";
import { handle } from "./handle";

/** Asks the API while a page is drawn, as the person who opened it. Same request and answer as from outside, without the way over the network */
export async function read<K extends Key & `GET ${string}`>(key: K, options?: Options): Promise<Answer<K>> {
  const { url, init } = toRequest(key, options);
  const cookie = (await headers()).get("cookie") ?? "";
  const response = await handle(new Request(new URL(url, "http://page.internal"), { ...init, headers: { cookie } }));
  try {
    return await readAnswer<K>(response);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === "login") redirect("/login");
    if (error.code === "notShop" || error.code === "notOperator") redirect("/me");
    if (error.code === "secondStep") redirect("/admin/verify");
    if (error.status === 404 || error.status === 400) notFound();
    throw error;
  }
}
