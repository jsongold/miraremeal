import "server-only";
import type { Shop } from "@/lib/dishes";
import type { User } from "@/lib/types";

/**
 * batch is a program and not a person. visitor is anyone, and user is null without a session.
 * user includes guests. member has signed up. shop and operator have also passed the second login step
 */
export type Access = "anyone" | "batch" | "visitor" | "user" | "member" | "shop" | "operator";

type Context<A extends Access> = {
  params: Record<string, string>; query: URLSearchParams; body: Record<string, unknown>;
  user: A extends "anyone" | "batch" ? null : A extends "visitor" ? User | null : User; shop: A extends "shop" ? Shop : null; passedSecondStep: boolean;
};
export type Route<A extends Access = Access, T = unknown> = { access: A; run: (context: Context<A>) => Promise<T>; maxBody?: number };
/** maxBody is in characters */
export const route = <A extends Access, T>(access: A, run: (context: Context<A>) => Promise<T>, maxBody?: number): Route<A, T> => ({ access, run, maxBody });

/** An answer that is not a result. The code is for the app, which has the words for it. details say what exactly is wrong */
export class Refused extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409, readonly code: string, readonly details: object = {}) { super(code); }
}
export const invalid = () => new Refused(400, "invalid");
export const notFound = () => new Refused(404, "notFound");
