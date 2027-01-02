import type { Routes } from "./routes";

// How the browser, the pages and later the app write a request, with the types of the answers. Only types come from the server.

export type Key = keyof Routes;
export type Answer<K extends Key> = Awaited<ReturnType<Routes[K]["run"]>>;
export type Options = { params?: Record<string, string>; query?: Record<string, string>; body?: Record<string, unknown> };

/** The API said no. 0 is for when it could not be reached */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: { fields?: string[]; names?: string[]; count?: number } = {}) { super(`${status} ${code}`); }
}

export function toRequest(key: Key, { params = {}, query, body }: Options = {}) {
  const [method, path] = key.split(" ") as [string, string];
  const filled = path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ""));
  return {
    url: `/api/v1${filled}${query ? `?${new URLSearchParams(query)}` : ""}`,
    init: { method, ...(body && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) },
  };
}

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
export async function readAnswer<K extends Key>(response: Response): Promise<Answer<K>> {
  // ponytail: any text that is exactly a time becomes a Date. Name the fields if a text of a person can ever look like that
  const body = JSON.parse(await response.text(), (_, value) => (typeof value === "string" && TIME.test(value) ? new Date(value) : value));
  if (!response.ok) throw new ApiError(response.status, body?.error?.code ?? "failed", body?.error);
  return body;
}
