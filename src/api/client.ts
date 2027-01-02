"use client";
import { type Answer, ApiError, type Key, type Options, readAnswer, toRequest } from "./call";

/** Asks the API from the browser. Throws an ApiError when it says no */
export async function send<K extends Key>(key: K, options?: Options): Promise<Answer<K>> {
  const { url, init } = toRequest(key, options);
  const response = await fetch(url, init).catch(() => { throw new ApiError(0, "offline"); });
  return readAnswer<K>(response).catch((error) => { throw error instanceof ApiError ? error : new ApiError(response.status, "failed"); });
}
