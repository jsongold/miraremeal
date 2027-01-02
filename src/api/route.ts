import "server-only";
import type { Shop } from "@/lib/dishes";
import type { User } from "@/lib/types";

/** visitor is anyone, and user is null without a session. user includes guests. member has signed up. shop has also passed the second login step */
export type Access = "anyone" | "visitor" | "user" | "member" | "shop";

type Context<A extends Access> = {
  params: Record<string, string>; query: URLSearchParams; body: Record<string, unknown>;
  user: A extends "anyone" ? null : A extends "visitor" ? User | null : User; shop: A extends "shop" ? Shop : null;
};
export type Route<A extends Access = Access, T = unknown> = { access: A; run: (context: Context<A>) => Promise<T> };
export const route = <A extends Access, T>(access: A, run: (context: Context<A>) => Promise<T>): Route<A, T> => ({ access, run });

/** An answer that is not a result. The code is for the app, which has the words for it */
export class Refused extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409, readonly code: string) { super(code); }
}
export const invalid = () => new Refused(400, "invalid");
export const notFound = () => new Refused(404, "notFound");
